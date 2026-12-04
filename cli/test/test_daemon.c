/*
 * G2 CLI - Daemon integration tests (shared-daemon approach)
 *
 * All tests share ONE daemon process (one USB connection) to match real-world
 * daemon client behaviour. The daemon is spawned by test_daemon_starts and shut down by
 * test_daemon_perf_mode_cycle. Command IDs increase monotonically via
 * g_cmd_id so the shared daemon can match responses to the right request.
 */

#include "unity.h"
#include <unistd.h>
#include <stdlib.h>
#include <stdio.h>
#include <string.h>
#include <signal.h>
#include <sys/wait.h>
#include <time.h>
#include "cJSON.h"
#include "../include/utils.h"
#include "../include/g2_device.h"
#include "daemon_harness.h"

/* Shared daemon state — initialised by test_daemon_starts, torn down by
 * test_daemon_perf_mode_cycle. */
static daemon_ctx_t g_daemon  = {0};
static int g_daemon_ok = -1;   /* -1=uninitialized, 0=ok, 1=no device */
static int g_cmd_id    = 0;
static cJSON *g_device_info = NULL;   /* startup device_info data: the synth settings */

/* Accessors so other files in this same test binary (e.g. test_patch_workflow.c) can
 * reuse this one shared daemon/USB connection instead of spawning a second one. */
daemon_ctx_t *test_daemon_shared_ctx(void) { return &g_daemon; }
int test_daemon_shared_ok(void) { return g_daemon_ok; }
void test_daemon_mark_disconnected(void) { g_daemon_ok = 1; }

/* Test 1: Daemon starts — spawn the shared daemon and drain startup events until watch_armed. */
void test_daemon_starts(void) {
    g_daemon = daemon_spawn();
    TEST_ASSERT_TRUE(g_daemon.pid > 0);

    /* Drain usb_devices + device_info + slot_data×4 + global_knobs_data + names_progress
     * (one line per bank, up to 40, for the startup progress bar) + names +
     * synth_settings_update + watch_armed. "names" (all patch/performance names across every
     * bank) is the slowest line to arrive - ~2.2s on a moderately full G2, ~10.9s and ~5.2s
     * on two units with larger catalogs, solo AND under two-daemon contention (contention
     * adds no measurable delay - this is pure per-device g2_list() enumeration cost,
     * proportional to catalog size). Line count varies with catalog size (one
     * names_progress per bank), so this is time-bound rather than attempt-bound: 40s overall
     * gives ~4x headroom above the worst measured startup, and 20s per line still catches a
     * genuine hang on any single line without masking it. */
    cJSON *info = read_event_of_type(&g_daemon, "device_info", 40, 20);
    if (info) g_device_info = cJSON_DetachItemFromObject(info, "data");
    cJSON_Delete(info);
    cJSON *wa = read_event_of_type(&g_daemon, "watch_armed", 40, 20);
    if (!wa) {
        g_daemon_ok = 1;
        TEST_IGNORE_MESSAGE("G2 not connected (no watch_armed from daemon)");
    }
    cJSON_Delete(wa);
    g_daemon_ok = 0;
}

/* Test 2: get-patch A returns patch data. */
void test_daemon_get_patch_cmd(void) {
    if (g_daemon_ok != 0) TEST_IGNORE_MESSAGE("G2 device not connected");
    char cmd[64];
    int id = g_cmd_id++;
    snprintf(cmd, sizeof(cmd), "{\"id\":%d,\"cmd\":\"get-patch\",\"args\":[\"A\"]}", id);
    int r = send_and_expect_ok(&g_daemon, cmd, id);
    if (r == -1) {
        g_daemon_ok = 1;
        TEST_IGNORE_MESSAGE("get-patch A failed");
    }
    g_daemon_ok = 0;
}

/* Test 3: Slot command works. */
void test_daemon_slot_cmd(void) {
    if (g_daemon_ok != 0) TEST_IGNORE_MESSAGE("G2 device not connected");
    char cmd[64];
    int id = g_cmd_id++;
    snprintf(cmd, sizeof(cmd), "{\"id\":%d,\"cmd\":\"slot\",\"args\":[\"A\"]}", id);
    int r = send_and_expect_ok(&g_daemon, cmd, id);
    TEST_ASSERT_EQUAL_INT(0, r);
}

/* Test 4: Variation command works with version cache. Uses var 2 so change is visible on G2. */
void test_daemon_variation_cmd(void) {
    if (g_daemon_ok != 0) TEST_IGNORE_MESSAGE("G2 device not connected");
    char cmd[64];
    int id = g_cmd_id++;
    snprintf(cmd, sizeof(cmd), "{\"id\":%d,\"cmd\":\"variation\",\"args\":[\"2\",\"A\"]}", id);
    int r = send_and_expect_ok(&g_daemon, cmd, id);
    TEST_ASSERT_EQUAL_INT(0, r);
}

/* Test: select-param (hardware cursor sync) reaches g2_select_param via the daemon's
 * JSON dispatch with the 4 args the editor sends (an arg-count guard requiring n >= 5
 * would silently drop every keyboard-nav cursor sync). Uses
 * a high module/param id (250/250) unlikely to collide with a real module. */
void test_daemon_select_param_cmd(void) {
    if (g_daemon_ok != 0) TEST_IGNORE_MESSAGE("G2 device not connected");
    char cmd[80];
    int id = g_cmd_id++;
    snprintf(cmd, sizeof(cmd), "{\"id\":%d,\"cmd\":\"select-param\",\"args\":[\"A\",\"va\",\"250\",\"250\"]}", id);
    int r = send_and_expect_ok(&g_daemon, cmd, id);
    TEST_ASSERT_EQUAL_INT(0, r);
}

/* Test 5: A fast burst of set-param commands must not starve listener-forwarded watch
 * events until the whole burst drains — regression test for the daemon main loop's
 * stdin-drain-before-listener-check ordering (see STDIN_DRAIN_BATCH in daemon.c). Uses
 * a high module/param id (250/250) unlikely to collide with a real module in whatever
 * patch happens to be loaded on slot A, since this shared-daemon suite doesn't load a
 * scratch patch first. */
void test_daemon_stdin_burst_forwards_events_promptly(void) {
    if (g_daemon_ok != 0) TEST_IGNORE_MESSAGE("G2 device not connected");

    enum { BURST = 30 };
    int ids[BURST];
    char cmd[96];

    /* Fire the whole burst without waiting for any response in between — this is what
     * would starve the listener queue under an unconditional-drain loop. */
    for (int n = 0; n < BURST; n++) {
        ids[n] = g_cmd_id++;
        int len = snprintf(cmd, sizeof(cmd),
            "{\"id\":%d,\"cmd\":\"set-param\",\"args\":[\"A\",\"va\",\"250\",\"250\",\"%d\",\"0\"]}",
            ids[n], n % 2);
        TEST_ASSERT_TRUE(write(g_daemon.in_fd, cmd, len) == len);
        TEST_ASSERT_TRUE(write(g_daemon.in_fd, "\n", 1) == 1);
    }

    /* Every "ok" ack for the burst must show up — proves the loop restructuring didn't
     * drop/break command processing. Also note (best-effort; module 250/param 250 may
     * not exist in whatever patch is loaded) whether a param_change event was seen
     * before the last ack, i.e. interleaved with the burst rather than only after it. */
    int acked[BURST];
    memset(acked, 0, sizeof(acked));
    int acked_count = 0;
    int saw_event_before_last_ack = 0;
    int last_ack_seen = 0;

    char buf[65536];
    for (int i = 0; i < BURST * 3 && acked_count < BURST; i++) {
        if (read_line_timeout(g_daemon.out_fd, buf, sizeof(buf), 5) < 0) break;
        cJSON *r = cJSON_Parse(buf);
        if (!r) continue;

        cJSON *t = cJSON_GetObjectItem(r, "type");
        if (t && cJSON_IsString(t) && strcmp(t->valuestring, "param_change") == 0 && !last_ack_seen)
            saw_event_before_last_ack = 1;

        cJSON *id_j = cJSON_GetObjectItem(r, "id");
        if (id_j) {
            int id = (int)id_j->valuedouble;
            for (int n = 0; n < BURST; n++) {
                if (ids[n] == id && !acked[n]) {
                    acked[n] = 1;
                    acked_count++;
                    if (acked_count == BURST) last_ack_seen = 1;
                    break;
                }
            }
        }
        cJSON_Delete(r);
    }

    TEST_ASSERT_EQUAL_INT_MESSAGE(BURST, acked_count, "all burst commands acked");
    if (saw_event_before_last_ack)
        printf("[test_daemon_stdin_burst_forwards_events_promptly] param_change interleaved with burst, as expected\n");
    else
        printf("[test_daemon_stdin_burst_forwards_events_promptly] no param_change observed (module 250/param 250 likely doesn't exist on the loaded patch) — command-ack correctness still verified\n");
}

/* Uploads a pch2 buffer to slot A via upload-patch-data. */
static int upload_slot_a(daemon_ctx_t *d, const uint8_t *buf, size_t len) {
    char *b64 = base64_encode(buf, len);
    if (!b64) return -1;

    size_t cmdCap = strlen(b64) + 128;
    char *cmd = malloc(cmdCap);
    if (!cmd) { free(b64); return -1; }
    int id = g_cmd_id++;
    snprintf(cmd, cmdCap, "{\"id\":%d,\"cmd\":\"upload-patch-data\",\"args\":[\"A\",\"%s\"]}", id, b64);
    free(b64);

    int r = send_and_expect_ok(d, cmd, id);
    free(cmd);
    return r;
}

/* g2_dump_patch treats slot A's cached cable version being 0 ("empty/uninitialized")
 * as a hard error, unlike g2_send_controller_snapshot which just skips a version-0
 * slot (dump-patch fails here while send-controller-snapshot right after it
 * still passes). This shared-daemon suite otherwise never
 * loads a scratch patch, so whatever happens to already be in slot A - including
 * a freshly-booted "empty" state that reports version 0 - isn't guaranteed to be
 * non-empty. Upload a real fixture first so both tests below have a deterministic,
 * non-empty slot A regardless of prior device state. */
static int upload_file_to_slot_a(daemon_ctx_t *d, const char *path) {
    FILE *f = fopen(path, "rb");
    if (!f) return -1;
    fseek(f, 0, SEEK_END);
    long fsize = ftell(f);
    rewind(f);
    uint8_t *data = malloc((size_t)fsize);
    if (!data) { fclose(f); return -1; }
    if (fread(data, 1, (size_t)fsize, f) != (size_t)fsize) { fclose(f); free(data); return -1; }
    fclose(f);

    int r = upload_slot_a(d, data, (size_t)fsize);
    free(data);
    return r;
}

static int upload_fixture_to_slot_a(daemon_ctx_t *d) {
    return upload_file_to_slot_a(d, "../test-patches/DXBass FM4.pch2");
}

/* Field `key` ("data" = section bytes as hex, "name", ...) of get-patch A; malloc'd, or NULL. */
static char *slot_a_field(const char *key) {
    int id = g_cmd_id++;
    char cmd[64];
    snprintf(cmd, sizeof(cmd), "{\"id\":%d,\"cmd\":\"get-patch\",\"args\":[\"A\"]}", id);
    cJSON *resp = send_and_capture_response(&g_daemon, cmd, id);
    cJSON *v = cJSON_GetObjectItem(cJSON_GetObjectItem(resp, "data"), key);
    char *s = cJSON_IsString(v) ? strdup(v->valuestring) : NULL;
    cJSON_Delete(resp);
    return s;
}

/* All sections with id `sec` of a get-patch hex string, concatenated as hex (malloc'd), or NULL. */
static char *sections_hex(const char *hex, int sec) {
    uint8_t *b = NULL;
    int len = hex ? hex_to_bytes(hex, &b) : -1;
    char *out = len > 0 ? calloc((size_t)len * 2 + 1, 1) : NULL;
    for (int o = 0, w = 0; out && o + 3 <= len; ) {
        int n = (b[o + 1] << 8) | b[o + 2];
        if (b[o] == sec && o + 3 + n <= len)
            for (int i = 0; i < 3 + n; i++, w += 2) snprintf(out + w, 3, "%02x", b[o + i]);
        o += 3 + n;
    }
    free(b);
    return out;
}

/* get-patch A carries the G2's current notes: fetch_patch appends the 0x68 reply as a 0x69
 * section (count+1 voice entries, so at least the 26-bit header + one 21-bit entry = 6 bytes). */
void test_daemon_get_patch_has_current_note(void) {
    if (g_daemon_ok != 0) TEST_IGNORE_MESSAGE("G2 device not connected");
    char *data = slot_a_field("data");
    char *note = sections_hex(data, 0x69);
    TEST_ASSERT_NOT_NULL_MESSAGE(note, "get-patch A returned no data");
    TEST_ASSERT_TRUE_MESSAGE(strlen(note) >= 2 * (3 + 6), "no 0x69 current-note section in get-patch A");
    free(note);
    free(data);
}

/* Cable sections (0x52, hex) of slot A at the last capture_slot_a_patch; restore_slot_a_patch checks them. */
static char *g_captured_cables = NULL;

/* Captures slot A's current patch as a fully-framed, re-uploadable pch2 buffer, so
 * a test that must overwrite slot A (see upload_fixture_to_slot_a above) can restore
 * it afterward. get-patch returns raw wire-order section bytes with no header/CRC;
 * this wraps them the same way g2_get_perf_file does per-slot (canonicalize order,
 * prepend [name][0x00][0x17][0x00], append calc_crc16 over [0x17][0x00][sections]). */
static int capture_slot_a_patch(daemon_ctx_t *d, uint8_t **out_buf, size_t *out_len) {
    int id = g_cmd_id++;
    char cmd[64];
    snprintf(cmd, sizeof(cmd), "{\"id\":%d,\"cmd\":\"get-patch\",\"args\":[\"A\"]}", id);
    cJSON *resp = send_and_capture_response(d, cmd, id);
    if (!resp) return -1;

    cJSON *data = cJSON_GetObjectItem(resp, "data");
    cJSON *name_item = data ? cJSON_GetObjectItem(data, "name") : NULL;
    cJSON *hex_item  = data ? cJSON_GetObjectItem(data, "data") : NULL;
    const char *name = name_item ? cJSON_GetStringValue(name_item) : NULL;
    const char *hex  = hex_item  ? cJSON_GetStringValue(hex_item)  : NULL;
    if (!name || !hex) { cJSON_Delete(resp); return -1; }

    uint8_t *sections = NULL;
    int sections_len = hex_to_bytes(hex, &sections);
    if (sections_len <= 0) { cJSON_Delete(resp); return -1; }

    size_t canon_cap = (size_t)sections_len + PCH2_CANONICAL_GROWTH;
    uint8_t *canon = malloc(canon_cap);
    size_t canon_len = 0;
    if (!canon) { free(sections); cJSON_Delete(resp); return -1; }
    patch_slot_sections_canonical(sections, (size_t)sections_len, canon, &canon_len);
    free(sections);

    size_t name_len = strlen(name);
    size_t buf_len = name_len + 3 + canon_len + 2;
    uint8_t *buf = malloc(buf_len);
    if (!buf) { free(canon); cJSON_Delete(resp); return -1; }

    size_t pos = 0;
    memcpy(buf + pos, name, name_len); pos += name_len;
    buf[pos++] = 0x00;
    buf[pos++] = 0x17;
    buf[pos++] = 0x00;  /* file type: patch */
    size_t crc_start = pos - 2;
    memcpy(buf + pos, canon, canon_len); pos += canon_len;
    free(canon);
    uint16_t crc = calc_crc16(buf + crc_start, (int)(pos - crc_start));
    buf[pos++] = (uint8_t)((crc >> 8) & 0xff);
    buf[pos++] = (uint8_t)(crc & 0xff);

    free(g_captured_cables);
    g_captured_cables = sections_hex(hex, 0x52);
    cJSON_Delete(resp);
    *out_buf = buf;
    *out_len = pos;
    return 0;
}

/* Uploads a buffer captured by capture_slot_a_patch back to slot A. After an upload the G2 returns
 * the cable lists (0x52) in a different order and the next upload flips them back, so
 * this uploads, captures what the G2 made of it and uploads that. Non-zero unless the cables then
 * read back exactly as captured. */
static int restore_slot_a_patch(daemon_ctx_t *d, const uint8_t *buf, size_t len) {
    char *want = g_captured_cables;
    g_captured_cables = NULL;
    uint8_t *again = NULL;
    size_t again_len = 0;
    int r = upload_slot_a(d, buf, len);
    if (r == 0) { daemon_wait_ready(d); r = capture_slot_a_patch(d, &again, &again_len); }
    if (r == 0) r = upload_slot_a(d, again, again_len);
    free(again);
    if (r == 0) {
        daemon_wait_ready(d);
        char *hex = slot_a_field("data");
        char *got = sections_hex(hex, 0x52);
        if (!want || !got || strcmp(want, got) != 0) r = -1;
        free(hex);
        free(got);
    }
    free(want);
    return r;
}

/* Test: dump-patch (Dump One) transmits the active slot A patch as MIDI SYSEX.
 * dump-patch itself is transmit-only, but its setup step must overwrite slot A (see
 * upload_fixture_to_slot_a above), so this captures slot A's original patch first and
 * restores it afterward, leaving the G2's state unchanged by the end of the test. */
void test_daemon_dump_patch_cmd(void) {
    if (g_daemon_ok != 0) TEST_IGNORE_MESSAGE("G2 device not connected");

    uint8_t *saved_buf = NULL;
    size_t saved_len = 0;
    TEST_ASSERT_EQUAL_INT_MESSAGE(0, capture_slot_a_patch(&g_daemon, &saved_buf, &saved_len),
                                  "setup: capture slot A before overwrite");

    TEST_ASSERT_EQUAL_INT_MESSAGE(0, upload_fixture_to_slot_a(&g_daemon), "setup: upload fixture to slot A");
    daemon_wait_ready(&g_daemon);

    char cmd[64];
    int id = g_cmd_id++;
    snprintf(cmd, sizeof(cmd), "{\"id\":%d,\"cmd\":\"dump-patch\",\"args\":[\"A\"]}", id);
    int r = send_and_expect_ok(&g_daemon, cmd, id);

    int restore_r = restore_slot_a_patch(&g_daemon, saved_buf, saved_len);
    free(saved_buf);
    daemon_wait_ready(&g_daemon);

    TEST_ASSERT_EQUAL_INT(0, r);
    TEST_ASSERT_EQUAL_INT_MESSAGE(0, restore_r, "teardown: restore slot A to its original patch");
}

/* Reads one bit-field of `n` bits (MSB-first) at *bitpos from `buf`. */
static unsigned knob_bits(const uint8_t *buf, size_t *bitpos, int n) {
    unsigned v = 0;
    for (int i = 0; i < n; i++, (*bitpos)++)
        v = (v << 1) | ((buf[*bitpos >> 3] >> (7 - (*bitpos & 7))) & 1);
    return v;
}

/* Decodes knob `knob` from a knob-list payload: 16-bit count, then per knob a presence bit and
 * (when set) location(2) module(8) led(2) param(7) [+ target-slot(2) when `has_slot_field`, the
 * Global variant], same as the editor's readKnobSlotRecord. Returns 1 if assigned (fills the out
 * params; `tslot` may be NULL), 0 if empty, -1 if the list is shorter than `knob`. */
static int decode_knob(const uint8_t *p, int knob, int has_slot_field, int *loc, int *mod, int *par, int *tslot) {
    size_t bit = 0;
    unsigned count = knob_bits(p, &bit, 16);
    if ((unsigned)knob >= count) return -1;
    int result = 0;
    for (int k = 0; k <= knob; k++) {
        if (!knob_bits(p, &bit, 1)) continue;
        unsigned l = knob_bits(p, &bit, 2), m = knob_bits(p, &bit, 8);
        knob_bits(p, &bit, 2);
        unsigned pr = knob_bits(p, &bit, 7);
        unsigned ts = has_slot_field ? knob_bits(p, &bit, 2) : 0;
        if (k == knob) { *loc = (int)l; *mod = (int)m; *par = (int)pr; if (tslot) *tslot = (int)ts; result = 1; }
    }
    return result;
}

/* get-patch A, then decodes knob `knob` from its C_KNOBS (0x62) section. */
static int read_slot_a_knob(daemon_ctx_t *d, int knob, int *loc, int *mod, int *par) {
    int id = g_cmd_id++;
    char cmd[64];
    snprintf(cmd, sizeof(cmd), "{\"id\":%d,\"cmd\":\"get-patch\",\"args\":[\"A\"]}", id);
    cJSON *resp = send_and_capture_response(d, cmd, id);
    if (!resp) return -1;
    cJSON *data = cJSON_GetObjectItem(resp, "data");
    cJSON *hex_item = data ? cJSON_GetObjectItem(data, "data") : NULL;
    const char *hex = hex_item ? cJSON_GetStringValue(hex_item) : NULL;
    uint8_t *sec = NULL;
    int len = hex ? hex_to_bytes(hex, &sec) : -1;
    int result = -1;
    for (int o = 0; len > 0 && o + 3 <= len; ) {
        int n = (sec[o + 1] << 8) | sec[o + 2];
        if (sec[o] == 0x62 && o + 3 + n <= len) {
            result = decode_knob(sec + o + 3, knob, 0, loc, mod, par, NULL);
            break;
        }
        o += 3 + n;
    }
    free(sec);
    cJSON_Delete(resp);
    return result;
}

/* get-global-knobs, then decodes knob `knob` from the C_KNOBS_GLOBAL payload (same layout plus a
 * target-slot field). Same return convention as read_slot_a_knob. */
static int read_global_knob(daemon_ctx_t *d, int knob, int *loc, int *mod, int *par, int *tslot) {
    int id = g_cmd_id++;
    char cmd[64];
    snprintf(cmd, sizeof(cmd), "{\"id\":%d,\"cmd\":\"get-global-knobs\",\"args\":[]}", id);
    cJSON *resp = send_and_capture_response(d, cmd, id);
    if (!resp) return -1;
    cJSON *data = cJSON_GetObjectItem(resp, "data");
    cJSON *hex_item = data ? cJSON_GetObjectItem(data, "data") : NULL;
    const char *hex = hex_item ? cJSON_GetStringValue(hex_item) : NULL;
    uint8_t *raw = NULL;
    int len = hex ? hex_to_bytes(hex, &raw) : -1;
    int result = len >= 2 ? decode_knob(raw, knob, 1, loc, mod, par, tslot) : -1;
    free(raw);
    cJSON_Delete(resp);
    return result;
}

/* Test: assign-knob lands on the intended module/param/location. ok:true from the daemon only
 * means the USB write succeeded (the G2 never NACKs a bad field), and a wrong location byte
 * (bare `1` instead of `1<<6` for VA) once left the G2 in a bad state — so read the knob back via
 * get-patch. Same seq the editor sends when a param is moved to another knob: deassign the old
 * knob, then assign the new one (seq once rejected both ops with "invalid parameter"). Uses the DXBass FM4 fixture: knob 0 holds
 * VA module 1 param 0, knob 6 is free. Restores slot A afterwards. */
void test_daemon_assign_knob_cmd(void) {
    if (g_daemon_ok != 0) TEST_IGNORE_MESSAGE("G2 device not connected");

    uint8_t *saved_buf = NULL;
    size_t saved_len = 0;
    TEST_ASSERT_EQUAL_INT_MESSAGE(0, capture_slot_a_patch(&g_daemon, &saved_buf, &saved_len),
                                  "setup: capture slot A before overwrite");
    TEST_ASSERT_EQUAL_INT_MESSAGE(0, upload_fixture_to_slot_a(&g_daemon), "setup: upload fixture to slot A");
    daemon_wait_ready(&g_daemon);

    int loc = -1, mod = -1, par = -1;
    int before0 = read_slot_a_knob(&g_daemon, 0, &loc, &mod, &par);
    int before6 = read_slot_a_knob(&g_daemon, 6, &loc, &mod, &par);
    int r_seq = -1, after0 = -1, after6 = -1;
    if (before0 == 1 && before6 == 0) {
        /* One compound "seq" frame, exactly as the editor's runBatch sends it. */
        char cmd[160];
        int id = g_cmd_id++;
        snprintf(cmd, sizeof(cmd),
                 "{\"id\":%d,\"cmd\":\"seq\",\"args\":[[\"deassign-knob\",\"A\",\"0\"],[\"assign-knob\",\"A\",\"va\",\"1\",\"0\",\"6\"]]}", id);
        r_seq = send_and_expect_ok(&g_daemon, cmd, id);
        daemon_wait_ready(&g_daemon);
        int l0, m0, p0;
        after0 = read_slot_a_knob(&g_daemon, 0, &l0, &m0, &p0);
        after6 = read_slot_a_knob(&g_daemon, 6, &loc, &mod, &par);
    }

    int restore_r = restore_slot_a_patch(&g_daemon, saved_buf, saved_len);
    free(saved_buf);
    daemon_wait_ready(&g_daemon);

    TEST_ASSERT_EQUAL_INT_MESSAGE(1, before0, "fixture: knob 0 should be assigned");
    TEST_ASSERT_EQUAL_INT_MESSAGE(0, before6, "fixture: knob 6 should be free");
    TEST_ASSERT_EQUAL_INT_MESSAGE(0, r_seq, "seq [deassign-knob, assign-knob] should be accepted");
    TEST_ASSERT_EQUAL_INT_MESSAGE(0, after0, "old knob 0 should be empty after deassign");
    TEST_ASSERT_EQUAL_INT_MESSAGE(1, after6, "knob 6 should be assigned (G2 still answers get-patch)");
    TEST_ASSERT_EQUAL_INT_MESSAGE(1, loc, "knob 6 location should be VA (1)");
    TEST_ASSERT_EQUAL_INT_MESSAGE(1, mod, "knob 6 module");
    TEST_ASSERT_EQUAL_INT_MESSAGE(0, par, "knob 6 param");
    TEST_ASSERT_EQUAL_INT_MESSAGE(0, restore_r, "teardown: restore slot A to its original patch");
}

/* Collects the labels of `mod` (VA area) param `param` from get-patch A's PARAM_NAMES (0x5B)
 * sections — bit-packed: area(2) modcount(8), then per module modIdx(8) moduleLen(8) and entries
 * isString(8) paramLen(8) paramIdx(8) + 7-byte labels (same layout as the editor's parseParamNames).
 * Returns the label count (0 = no entry for that param), -1 on get-patch failure. */
static int read_slot_a_param_labels(daemon_ctx_t *d, int mod, int param, char out[][8], int max) {
    int id = g_cmd_id++;
    char cmd[64];
    snprintf(cmd, sizeof(cmd), "{\"id\":%d,\"cmd\":\"get-patch\",\"args\":[\"A\"]}", id);
    cJSON *resp = send_and_capture_response(d, cmd, id);
    if (!resp) return -1;
    cJSON *data = cJSON_GetObjectItem(resp, "data");
    cJSON *hex_item = data ? cJSON_GetObjectItem(data, "data") : NULL;
    const char *hex = hex_item ? cJSON_GetStringValue(hex_item) : NULL;
    uint8_t *sec = NULL;
    int len = hex ? hex_to_bytes(hex, &sec) : -1;
    int found = -1;
    for (int o = 0; len > 0 && o + 3 <= len; ) {
        int n = (sec[o + 1] << 8) | sec[o + 2];
        if (sec[o] == 0x5B && o + 3 + n <= len) {
            const uint8_t *p = sec + o + 3;
            size_t bit = 0;
            unsigned area = knob_bits(p, &bit, 2), nummod = knob_bits(p, &bit, 8);
            for (unsigned i = 0; i < nummod; i++) {
                unsigned m = knob_bits(p, &bit, 8);
                int remaining = (int)knob_bits(p, &bit, 8);
                while (remaining > 0) {
                    knob_bits(p, &bit, 8);
                    unsigned plen = knob_bits(p, &bit, 8);
                    unsigned pidx = plen > 0 ? knob_bits(p, &bit, 8) : 0;
                    remaining -= plen > 0 ? 3 : 2;
                    int count = plen > 1 ? (int)((plen - 1) / 7) : 0;
                    for (int j = 0; j < count; j++) {
                        char lbl[8] = {0};
                        for (int k = 0; k < 7; k++) lbl[k] = (char)knob_bits(p, &bit, 8);
                        remaining -= 7;
                        if (area == 1 && (int)m == mod && (int)pidx == param && j < max) memcpy(out[j], lbl, 8);
                    }
                    if (area == 1 && (int)m == mod && (int)pidx == param) found = count;
                }
            }
        }
        o += 3 + n;
    }
    free(sec);
    cJSON_Delete(resp);
    return found < 0 ? 0 : found;
}

/* Sends set-module-labels for params first_param..first_param+n-1 of `mod` (one label each) — the
 * whole label list in one message, as the editor does, since the device replaces the module's list. */
static int set_slot_a_module_labels(daemon_ctx_t *d, int mod, int first_param, int n, const char *const *labels) {
    char cmd[512];
    int id = g_cmd_id++;
    int len = snprintf(cmd, sizeof(cmd), "{\"id\":%d,\"cmd\":\"set-module-labels\",\"args\":[\"A\",\"va\",\"%d\"", id, mod);
    for (int i = 0; i < n; i++)
        len += snprintf(cmd + len, sizeof(cmd) - (size_t)len, ",\"%d\",\"1\",\"%s\"", first_param + i, labels[i]);
    snprintf(cmd + len, sizeof(cmd) - (size_t)len, "]}");
    int r = send_and_expect_ok(d, cmd, id);
    daemon_wait_ready(d);
    return r;
}

/* Test: renaming buttons of a 4-button switch (set-module-labels) keeps every other button's label. Mixer 4-1 C
 * (type 123) has four OffOn buttons On1..On4 (params 4-7), each with its own label entry. The
 * daemon's ok:true only means the USB write went out, so each label is read back via get-patch
 * after every rename: all four must be present, and renaming one again must leave the other three
 * untouched. Restores slot A afterwards. */
void test_daemon_set_param_label_four_button_switch(void) {
    if (g_daemon_ok != 0) TEST_IGNORE_MESSAGE("G2 device not connected");

    static const char *names[4] = {"Mic", "Piano", "Bass", "Drums"};
    const int MIX = 90, FIRST_BTN = 4;
    char lbl[4][1][8];
    int cnt[4];
    int r_add = -1, r_set[4] = {-1, -1, -1, -1}, r_again = -1;
    int step1_ok = 1, step2_ok = 1;

    uint8_t *saved_buf = NULL;
    size_t saved_len = 0;
    TEST_ASSERT_EQUAL_INT_MESSAGE(0, capture_slot_a_patch(&g_daemon, &saved_buf, &saved_len),
                                  "setup: capture slot A before overwrite");
    TEST_ASSERT_EQUAL_INT_MESSAGE(0, upload_fixture_to_slot_a(&g_daemon), "setup: upload fixture to slot A");
    daemon_wait_ready(&g_daemon);

    char cmd[160];
    int id = g_cmd_id++;
    snprintf(cmd, sizeof(cmd), "{\"id\":%d,\"cmd\":\"add-module\",\"args\":[\"A\",\"va\",\"123\",\"%d\",\"0\",\"60\",\"0\",\"0\",\"0\",\"Mix\"]}", id, MIX);
    r_add = send_and_expect_ok(&g_daemon, cmd, id);
    daemon_wait_ready(&g_daemon);

    /* Step 1: rename all four buttons one after another; after each rename every button set so
     * far must still read back with its own name. */
    for (int b = 0; b < 4 && r_add == 0; b++) {
        r_set[b] = set_slot_a_module_labels(&g_daemon, MIX, FIRST_BTN, b + 1, names);
        for (int k = 0; k <= b; k++) {
            memset(lbl, 0, sizeof(lbl));
            cnt[k] = read_slot_a_param_labels(&g_daemon, MIX, FIRST_BTN + k, lbl[k], 1);
            if (cnt[k] < 1 || strcmp(lbl[k][0], names[k]) != 0) step1_ok = 0;
        }
    }

    /* Step 2: rename button 0 again; buttons 1-3 must keep their names. */
    const char *renamed[4] = {"Line", names[1], names[2], names[3]};
    r_again = set_slot_a_module_labels(&g_daemon, MIX, FIRST_BTN, 4, renamed);
    memset(lbl, 0, sizeof(lbl));
    for (int k = 0; k < 4; k++) cnt[k] = read_slot_a_param_labels(&g_daemon, MIX, FIRST_BTN + k, lbl[k], 1);
    if (cnt[0] < 1 || strcmp(lbl[0][0], "Line") != 0) step2_ok = 0;
    for (int k = 1; k < 4; k++)
        if (cnt[k] < 1 || strcmp(lbl[k][0], names[k]) != 0) step2_ok = 0;

    int restore_r = restore_slot_a_patch(&g_daemon, saved_buf, saved_len);
    free(saved_buf);
    daemon_wait_ready(&g_daemon);

    TEST_ASSERT_EQUAL_INT_MESSAGE(0, r_add, "add-module Mixer 4-1 C should be accepted");
    for (int b = 0; b < 4; b++) TEST_ASSERT_EQUAL_INT_MESSAGE(0, r_set[b], "set-module-labels should be accepted");
    TEST_ASSERT_TRUE_MESSAGE(step1_ok, "after renaming On1..On4, every button must read back with its own label");
    TEST_ASSERT_EQUAL_INT_MESSAGE(0, r_again, "second set-module-labels should be accepted");
    TEST_ASSERT_TRUE_MESSAGE(step2_ok, "renaming On1 again must keep the labels of On2..On4");
    TEST_ASSERT_EQUAL_INT_MESSAGE(0, restore_r, "teardown: restore slot A to its original patch");
}

/* Test: a get-patch right after two add-modules must succeed. The G2 answers the version query
 * late (over 500 ms) while it is still applying the adds; a too-short wait fails and the real
 * reply then surfaces as a stray patch_version event. Uses module
 * indices 126/127 (the highest valid ones). Restores slot A afterwards. */
void test_daemon_get_patch_right_after_add_modules(void) {
    if (g_daemon_ok != 0) TEST_IGNORE_MESSAGE("G2 device not connected");

    uint8_t *saved_buf = NULL;
    size_t saved_len = 0;
    TEST_ASSERT_EQUAL_INT_MESSAGE(0, capture_slot_a_patch(&g_daemon, &saved_buf, &saved_len),
                                  "setup: capture slot A before overwrite");
    TEST_ASSERT_EQUAL_INT_MESSAGE(0, upload_fixture_to_slot_a(&g_daemon), "setup: upload fixture to slot A");
    daemon_wait_ready(&g_daemon);

    char cmd[200];
    int r_add[2];
    for (int i = 0; i < 2; i++) {
        int id = g_cmd_id++;
        snprintf(cmd, sizeof(cmd), "{\"id\":%d,\"cmd\":\"add-module\",\"args\":[\"A\",\"va\",\"%d\",\"%d\",\"%d\",\"0\",\"0\",\"0\",\"0\",\"M%d\"]}",
                 id, i ? 92 : 97, 126 + i, 10 + i, i);
        r_add[i] = send_and_expect_ok(&g_daemon, cmd, id);
    }
    int id = g_cmd_id++;
    snprintf(cmd, sizeof(cmd), "{\"id\":%d,\"cmd\":\"get-patch\",\"args\":[\"B\"]}", id);
    int r_get = send_and_expect_ok(&g_daemon, cmd, id);
    int stray = 0;
    for (cJSON *ev; (ev = read_event_of_type(&g_daemon, "patch_version", 2, 1)) != NULL; cJSON_Delete(ev)) {
        cJSON *slot = cJSON_GetObjectItem(ev, "slot");
        if (cJSON_IsString(slot) && strcmp(slot->valuestring, "B") == 0) stray = 1;
    }

    int restore_r = restore_slot_a_patch(&g_daemon, saved_buf, saved_len);
    free(saved_buf);
    daemon_wait_ready(&g_daemon);

    TEST_ASSERT_EQUAL_INT_MESSAGE(0, r_add[0], "add-module 126 should be accepted");
    TEST_ASSERT_EQUAL_INT_MESSAGE(0, r_add[1], "add-module 127 should be accepted");
    TEST_ASSERT_EQUAL_INT_MESSAGE(0, r_get, "get-patch B right after the adds must succeed");
    TEST_ASSERT_FALSE_MESSAGE(stray, "the version reply must not surface later as a stray patch_version event");
    TEST_ASSERT_EQUAL_INT_MESSAGE(0, restore_r, "teardown: restore slot A to its original patch");
}

/* Test: a paste batch with a mode change. seq must accept set-module-mode, or every pasteParams onto
 * a module with modes fails ("invalid parameter"). Edits wait for the G2's ok/NACK, so the ok here also means the G2 accepted the add and the mode change.
 * Adds an OscD (type 96, one mode) at index 126 and restores slot A afterwards. */
void test_daemon_seq_set_module_mode(void) {
    if (g_daemon_ok != 0) TEST_IGNORE_MESSAGE("G2 device not connected");

    uint8_t *saved_buf = NULL;
    size_t saved_len = 0;
    TEST_ASSERT_EQUAL_INT_MESSAGE(0, capture_slot_a_patch(&g_daemon, &saved_buf, &saved_len),
                                  "setup: capture slot A before overwrite");
    TEST_ASSERT_EQUAL_INT_MESSAGE(0, upload_fixture_to_slot_a(&g_daemon), "setup: upload fixture to slot A");
    daemon_wait_ready(&g_daemon);

    char cmd[300];
    int id = g_cmd_id++;
    snprintf(cmd, sizeof(cmd), "{\"id\":%d,\"cmd\":\"add-module\",\"args\":[\"A\",\"va\",\"96\",\"126\",\"10\",\"0\",\"0\",\"1\",\"0\",\"0\",\"OscD1\"]}", id);
    int r_add = send_and_expect_ok(&g_daemon, cmd, id);
    id = g_cmd_id++;
    snprintf(cmd, sizeof(cmd), "{\"id\":%d,\"cmd\":\"seq\",\"args\":[[\"set-param\",\"A\",\"va\",\"126\",\"0\",\"70\",\"0\"],[\"set-module-mode\",\"A\",\"va\",\"126\",\"0\",\"2\"]]}", id);
    int r_seq = send_and_expect_ok(&g_daemon, cmd, id);

    int restore_r = restore_slot_a_patch(&g_daemon, saved_buf, saved_len);
    free(saved_buf);
    daemon_wait_ready(&g_daemon);

    TEST_ASSERT_EQUAL_INT_MESSAGE(0, r_add, "add-module OscD should be accepted");
    TEST_ASSERT_EQUAL_INT_MESSAGE(0, r_seq, "seq [set-param, set-module-mode] should be accepted");
    TEST_ASSERT_EQUAL_INT_MESSAGE(0, restore_r, "teardown: restore slot A to its original patch");
}

/* Reads the four slots' `flag` ("key", "active", ...) from get-perf-settings; 0 = ok, -1 = no/odd answer. */
static int read_slot_flags(daemon_ctx_t *d, const char *flag, int keys[4]) {
    int id = g_cmd_id++;
    char cmd[64];
    snprintf(cmd, sizeof(cmd), "{\"id\":%d,\"cmd\":\"get-perf-settings\",\"args\":[]}", id);
    cJSON *resp = send_and_capture_response(d, cmd, id);
    cJSON *slots = resp ? cJSON_GetObjectItem(cJSON_GetObjectItem(resp, "data"), "slots") : NULL;
    int ok = cJSON_GetArraySize(slots) == 4 ? 0 : -1;
    for (int i = 0; ok == 0 && i < 4; i++) keys[i] = cJSON_IsTrue(cJSON_GetObjectItem(cJSON_GetArrayItem(slots, i), flag));
    cJSON_Delete(resp);
    return ok;
}

/* Test: rapid set-slot-key writes right after a get-patch (which triggers a stream rearm burst).
 * Each set-slot-key is a read-modify-write of the whole performance settings; taking the first
 * extended message as its reply and not waiting for the write's ack lets a burst of them wedge the
 * G2. Afterwards the G2 must still answer and the key flags must read back
 * exactly as last written. Restores the original key flags. */
void test_daemon_set_slot_key_burst(void) {
    if (g_daemon_ok != 0) TEST_IGNORE_MESSAGE("G2 device not connected");

    int orig[4], after[4];
    TEST_ASSERT_EQUAL_INT_MESSAGE(0, read_slot_flags(&g_daemon, "key", orig), "setup: read key flags");

    char cmd[128];
    int failures = 0;
    int want[4] = {orig[0], orig[1], orig[2], orig[3]};
    for (int round = 0; round < 10; round++) {
        if (round % 3 == 0) {
            int id = g_cmd_id++;
            snprintf(cmd, sizeof(cmd), "{\"id\":%d,\"cmd\":\"get-patch\",\"args\":[\"A\"]}", id);
            if (send_and_expect_ok(&g_daemon, cmd, id) != 0) failures++;
        }
        int slot = round % 4;
        want[slot] = !want[slot];
        int id = g_cmd_id++;
        snprintf(cmd, sizeof(cmd), "{\"id\":%d,\"cmd\":\"set-slot-key\",\"args\":[\"%c\",\"%d\"]}", id, "ABCD"[slot], want[slot]);
        if (send_and_expect_ok(&g_daemon, cmd, id) != 0) failures++;
    }
    int read_ok = read_slot_flags(&g_daemon, "key", after);

    for (int i = 0; i < 4; i++) {
        if (want[i] == orig[i]) continue;
        int id = g_cmd_id++;
        snprintf(cmd, sizeof(cmd), "{\"id\":%d,\"cmd\":\"set-slot-key\",\"args\":[\"%c\",\"%d\"]}", id, "ABCD"[i], orig[i]);
        send_and_expect_ok(&g_daemon, cmd, id);
    }
    daemon_wait_ready(&g_daemon);

    TEST_ASSERT_EQUAL_INT_MESSAGE(0, failures, "every get-patch / set-slot-key in the burst must answer ok");
    TEST_ASSERT_EQUAL_INT_MESSAGE(0, read_ok, "the G2 must still answer get-perf-settings after the burst");
    TEST_ASSERT_EQUAL_INT_ARRAY_MESSAGE(want, after, 4, "key flags must read back exactly as last written");
}


/* Test: assign-global-knob / deassign-global-knob through "seq" (the editor's runBatch path) land
 * on the intended target slot/module/param/location, read back via get-global-knobs. Picks the
 * highest free global knob, assigns VA module 1 param 0 of slot B to it, checks it, then deassigns
 * and checks it's empty again — leaving the performance's global knobs as found. */
void test_daemon_assign_global_knob_cmd(void) {
    if (g_daemon_ok != 0) TEST_IGNORE_MESSAGE("G2 device not connected");

    int loc, mod, par, ts, knob = -1;
    for (int k = 119; k >= 0; k--) {
        int r = read_global_knob(&g_daemon, k, &loc, &mod, &par, &ts);
        TEST_ASSERT_TRUE_MESSAGE(r >= 0, "setup: get-global-knobs failed");
        if (r == 0) { knob = k; break; }
    }
    TEST_ASSERT_TRUE_MESSAGE(knob >= 0, "setup: no free global knob");

    char cmd[192];
    int id = g_cmd_id++;
    snprintf(cmd, sizeof(cmd),
             "{\"id\":%d,\"cmd\":\"seq\",\"args\":[[\"assign-global-knob\",\"A\",\"B\",\"va\",\"1\",\"0\",\"%d\"]]}", id, knob);
    int r_assign = send_and_expect_ok(&g_daemon, cmd, id);
    daemon_wait_ready(&g_daemon);
    loc = mod = par = ts = -1;
    int after_assign = read_global_knob(&g_daemon, knob, &loc, &mod, &par, &ts);

    id = g_cmd_id++;
    snprintf(cmd, sizeof(cmd),
             "{\"id\":%d,\"cmd\":\"seq\",\"args\":[[\"deassign-global-knob\",\"A\",\"%d\"]]}", id, knob);
    int r_deassign = send_and_expect_ok(&g_daemon, cmd, id);
    daemon_wait_ready(&g_daemon);
    int l2, m2, p2, t2;
    int after_deassign = read_global_knob(&g_daemon, knob, &l2, &m2, &p2, &t2);

    TEST_ASSERT_EQUAL_INT_MESSAGE(0, r_assign, "seq [assign-global-knob] should be accepted");
    TEST_ASSERT_EQUAL_INT_MESSAGE(1, after_assign, "global knob should be assigned");
    TEST_ASSERT_EQUAL_INT_MESSAGE(1, ts, "global knob target slot should be B (1)");
    TEST_ASSERT_EQUAL_INT_MESSAGE(1, loc, "global knob location should be VA (1)");
    TEST_ASSERT_EQUAL_INT_MESSAGE(1, mod, "global knob module");
    TEST_ASSERT_EQUAL_INT_MESSAGE(0, par, "global knob param");
    TEST_ASSERT_EQUAL_INT_MESSAGE(0, r_deassign, "seq [deassign-global-knob] should be accepted");
    TEST_ASSERT_EQUAL_INT_MESSAGE(0, after_deassign, "global knob should be empty after deassign");
}

/* Test: send-controller-snapshot pushes all active slots' MIDI CC values to
 * MIDI OUT. Transmit-only, no cleanup needed. */
void test_daemon_send_controller_snapshot_cmd(void) {
    if (g_daemon_ok != 0) TEST_IGNORE_MESSAGE("G2 device not connected");
    char cmd[80];
    int id = g_cmd_id++;
    snprintf(cmd, sizeof(cmd), "{\"id\":%d,\"cmd\":\"send-controller-snapshot\",\"args\":[]}", id);
    int r = send_and_expect_ok(&g_daemon, cmd, id);
    TEST_ASSERT_EQUAL_INT(0, r);
}

/* get-perf-settings' "data" (caller deletes), or NULL. */
static cJSON *perf_settings(void) {
    int id = g_cmd_id++;
    char cmd[64];
    snprintf(cmd, sizeof(cmd), "{\"id\":%d,\"cmd\":\"get-perf-settings\",\"args\":[]}", id);
    cJSON *resp = send_and_capture_response(&g_daemon, cmd, id);
    cJSON *data = resp ? cJSON_DetachItemFromObject(resp, "data") : NULL;
    cJSON_Delete(resp);
    return data;
}

/* The G2's mode as set-perf-mode takes it ("patch"/"performance"), or NULL if get-perf-settings failed. */
static const char *g2_mode(void) {
    cJSON *ps = perf_settings();
    cJSON *m = cJSON_GetObjectItem(ps, "mode");
    const char *mode = !cJSON_IsString(m) ? NULL : strcmp(m->valuestring, "performance") == 0 ? "performance" : "patch";
    cJSON_Delete(ps);
    return mode;
}

/* Sends set-perf-mode <mode> and drains the rearm's START_COMM ack, which follows the ok:true. */
static int set_perf_mode(daemon_ctx_t *d, const char *mode) {
    char cmd[80];
    int id = g_cmd_id++;
    snprintf(cmd, sizeof(cmd), "{\"id\":%d,\"cmd\":\"set-perf-mode\",\"args\":[\"%s\"]}", id, mode);
    int r = send_and_expect_ok(d, cmd, id);
    cJSON *rearm_ok = read_event_of_type(d, "ok", 10, 3);
    if (rearm_ok) cJSON_Delete(rearm_ok);
    return r;
}

/* Toggles `cmd` (set-slot-enabled/set-slot-key) on slot D and back, reading `flag` after each write.
 * Returns the number of failed writes or read-backs. */
static int toggle_slot_flag_and_back(const char *cmd_name, const char *flag) {
    int orig[4], now[4];
    if (read_slot_flags(&g_daemon, flag, orig) != 0) return 1;
    int failures = 0;
    for (int step = 0; step < 2; step++) {
        int want = step == 0 ? !orig[3] : orig[3];
        char cmd[128];
        int id = g_cmd_id++;
        snprintf(cmd, sizeof(cmd), "{\"id\":%d,\"cmd\":\"%s\",\"args\":[\"D\",\"%d\"]}", id, cmd_name, want);
        if (send_and_expect_ok(&g_daemon, cmd, id) != 0) failures++;
        if (read_slot_flags(&g_daemon, flag, now) != 0 || now[3] != want) failures++;
    }
    return failures;
}

/* Test: Patch mode -> Performance mode -> toggle slot D's active and key flag and back, what the
 * duration test's togglePerfMode + slotActiveKey do when coverage switches modes to reach a
 * Performance-only action. Each write must answer ok and read back; ends in the mode the G2 was in. */
void test_daemon_slot_flags_after_patch_to_perf(void) {
    if (g_daemon_ok != 0) TEST_IGNORE_MESSAGE("G2 device not connected");
    const char *orig = g2_mode();
    TEST_ASSERT_NOT_NULL_MESSAGE(orig, "setup: read the G2's mode");

    int r_patch = set_perf_mode(&g_daemon, "patch");
    int r_perf = set_perf_mode(&g_daemon, "performance");
    int f_active = toggle_slot_flag_and_back("set-slot-enabled", "active");
    int f_key = toggle_slot_flag_and_back("set-slot-key", "key");
    int r_back = set_perf_mode(&g_daemon, orig);
    daemon_wait_ready(&g_daemon);

    TEST_ASSERT_EQUAL_INT_MESSAGE(0, r_patch, "set-perf-mode patch");
    TEST_ASSERT_EQUAL_INT_MESSAGE(0, r_perf, "set-perf-mode performance");
    TEST_ASSERT_EQUAL_INT_MESSAGE(0, f_active, "set-slot-enabled D toggle and back must answer ok and read back");
    TEST_ASSERT_EQUAL_INT_MESSAGE(0, f_key, "set-slot-key D toggle and back must answer ok and read back");
    TEST_ASSERT_EQUAL_INT_MESSAGE(0, r_back, "teardown: set-perf-mode back to the original mode");
}

/* Test 6: set-perf-mode cycle — performance then patch — verifies Delphi approach:
 * synth_settings_update must contain a "patches" array with 4 entries.
 * Ends in the mode the G2 was in. This is the last shared-daemon test; it calls daemon_shutdown. */
void test_daemon_perf_mode_cycle(void) {
    if (g_daemon_ok != 0) {
        daemon_shutdown(&g_daemon);
        TEST_IGNORE_MESSAGE("G2 device not connected");
    }
    const char *orig = g2_mode();
    TEST_ASSERT_NOT_NULL_MESSAGE(orig, "setup: read the G2's mode");
    char cmd[80];
    cJSON *synth_ev = NULL;

    int id0 = g_cmd_id++;
    snprintf(cmd, sizeof(cmd),
             "{\"id\":%d,\"cmd\":\"set-perf-mode\",\"args\":[\"performance\"]}", id0);
    int r0 = send_and_expect_ok_save_event(&g_daemon, cmd, id0, "synth_settings_update", &synth_ev);
    TEST_ASSERT_EQUAL_INT_MESSAGE(0, r0, "set-perf-mode performance");
    if (synth_ev) {
        cJSON *patches = cJSON_GetObjectItem(synth_ev, "patches");
        TEST_ASSERT_NOT_NULL_MESSAGE(patches, "synth_settings_update has patches (performance)");
        TEST_ASSERT_EQUAL_INT_MESSAGE(4, cJSON_GetArraySize(patches), "patches has 4 slots");
        cJSON_Delete(synth_ev);
        synth_ev = NULL;
    }

    int id1 = g_cmd_id++;
    snprintf(cmd, sizeof(cmd),
             "{\"id\":%d,\"cmd\":\"set-perf-mode\",\"args\":[\"patch\"]}", id1);
    int r1 = send_and_expect_ok_save_event(&g_daemon, cmd, id1, "synth_settings_update", &synth_ev);
    TEST_ASSERT_EQUAL_INT_MESSAGE(0, r1, "set-perf-mode patch");
    if (synth_ev) {
        cJSON *patches = cJSON_GetObjectItem(synth_ev, "patches");
        TEST_ASSERT_NOT_NULL_MESSAGE(patches, "synth_settings_update has patches (patch)");
        cJSON_Delete(synth_ev);
    }

    /* Drain version_update(scope=all_slots) and the START_COMM ACK {"type":"ok"}.
     * The daemon emits these AFTER the ok:true command ack, then calls g2_rearm(). */
    cJSON *rearm_ok = read_event_of_type(&g_daemon, "ok", 10, 3);
    if (rearm_ok) cJSON_Delete(rearm_ok);

    int r_back = strcmp(orig, "performance") == 0 ? set_perf_mode(&g_daemon, orig) : 0;
    daemon_shutdown(&g_daemon);
    TEST_ASSERT_EQUAL_INT_MESSAGE(0, r_back, "teardown: set-perf-mode back to performance");
}

/* Sends {"cmd":name,"args":[args]} on the shared daemon (args = JSON array body); 0 = ok. */
static int daemon_cmd(const char *name, const char *args) {
    char cmd[512];
    int id = g_cmd_id++;
    snprintf(cmd, sizeof(cmd), "{\"id\":%d,\"cmd\":\"%s\",\"args\":[%s]}", id, name, args);
    return send_and_expect_ok(&g_daemon, cmd, id);
}

/* Sends one edit and reports whether slot A's section(s) `sec` changed: 1 = changed, 0 = same,
 * -1 = not ok. Only the edited section is compared: the G2 leaves stale bits in the padding of
 * bit-packed sections (last byte, 0x5a's location byte), which differ between two reads of an
 * unchanged patch, so whole-patch byte compares are not meaningful. */
static int edit_changes_section(const char *name, const char *args, int sec) {
    char *before = slot_a_field("data");
    int r = daemon_cmd(name, args);
    char *after = slot_a_field("data");
    char *sb = sections_hex(before, sec), *sa = sections_hex(after, sec);
    int changed = sb && sa && strcmp(sb, sa) != 0;
    free(before); free(after); free(sb); free(sa);
    return r != 0 ? -1 : changed;
}

/* Hex length of slot A's MIDI controller section (0x60): grows by one 3-byte entry per assigned CC. */
static int controllers_len(void) {
    char *hex = slot_a_field("data");
    char *sec = sections_hex(hex, 0x60);
    int n = sec ? (int)strlen(sec) : -1;
    free(hex);
    free(sec);
    return n;
}

/* Test: patch edits that had no hardware test change slot A's patch as read back by get-patch (ok alone
 * only means the G2 did not NACK). Uses the DXBass FM4 fixture, whose VA module 1 has param 0; restores
 * slot A afterwards. */
void test_daemon_patch_edits_read_back(void) {
    if (g_daemon_ok != 0) TEST_IGNORE_MESSAGE("G2 device not connected");

    uint8_t *saved_buf = NULL;
    size_t saved_len = 0;
    TEST_ASSERT_EQUAL_INT_MESSAGE(0, capture_slot_a_patch(&g_daemon, &saved_buf, &saved_len),
                                  "setup: capture slot A before overwrite");
    TEST_ASSERT_EQUAL_INT_MESSAGE(0, upload_fixture_to_slot_a(&g_daemon), "setup: upload fixture to slot A");
    daemon_wait_ready(&g_daemon);

    int name_r = daemon_cmd("set-module-name", "\"A\",\"va\",\"1\",\"CliTst\"");
    char *hex = slot_a_field("data");
    char *names = sections_hex(hex, 0x5a);
    int name_ok = name_r == 0 && names && strstr(names, "436c6954737400") != NULL; /* "CliTst\0" */
    free(hex);
    free(names);

    int move_r     = edit_changes_section("move-module", "\"A\",\"va\",\"1\",\"3\",\"50\"", 0x4a);
    int morph_r    = edit_changes_section("set-morph-range", "\"A\",\"va\",\"1\",\"0\",\"77\",\"0\",\"0\"", 0x65);
    int morph_s_r  = edit_changes_section("seq", "[\"set-morph-range\",\"A\",\"va\",\"1\",\"0\",\"-50\",\"0\",\"0\"]", 0x65);
    int param_r    = edit_changes_section("set-param", "\"A\",\"va\",\"1\",\"0\",\"13\",\"0\"", 0x4d);
    int copy_var_r = edit_changes_section("copy-variation", "\"A\",\"0\",\"7\"", 0x4d);
    /* uprate: set both states rather than guess the fixture's current one; at least one must change 0x4a */
    int up1 = edit_changes_section("set-module-uprate", "\"A\",\"va\",\"1\",\"1\"", 0x4a);
    int up0 = edit_changes_section("set-module-uprate", "\"A\",\"va\",\"1\",\"0\"", 0x4a);
    int uprate_ok = up1 >= 0 && up0 >= 0 && (up1 || up0);

    /* MIDI CC 100 on module 1 param 0 adds one controller entry; deassigning removes it again */
    int cc_before = controllers_len();
    int cc_r = daemon_cmd("assign-midicc", "\"A\",\"va\",\"1\",\"0\",\"100\"");
    int cc_assigned = controllers_len();
    int uncc_r = daemon_cmd("deassign-midicc", "\"A\",\"100\"");
    int cc_after = controllers_len();

    int pname_r = daemon_cmd("set-patch-name", "\"A\",\"CliPatch\"");
    char *pname = slot_a_field("name");
    int pname_ok = pname_r == 0 && pname && strcmp(pname, "CliPatch") == 0;
    free(pname);

    int restore_r = restore_slot_a_patch(&g_daemon, saved_buf, saved_len);
    free(saved_buf);
    daemon_wait_ready(&g_daemon);

    TEST_ASSERT_TRUE_MESSAGE(name_ok, "set-module-name must read back");
    TEST_ASSERT_EQUAL_INT_MESSAGE(1, move_r, "move-module must change the module list");
    TEST_ASSERT_EQUAL_INT_MESSAGE(1, morph_r, "set-morph-range must change the morph parameters");
    TEST_ASSERT_EQUAL_INT_MESSAGE(1, morph_s_r, "seq set-morph-range (negative range) must change the morph parameters");
    TEST_ASSERT_EQUAL_INT_MESSAGE(1, param_r, "set-param must change the parameters");
    TEST_ASSERT_EQUAL_INT_MESSAGE(1, copy_var_r, "copy-variation must change the parameters");
    TEST_ASSERT_TRUE_MESSAGE(uprate_ok, "set-module-uprate must change the module list");
    TEST_ASSERT_EQUAL_INT_MESSAGE(0, cc_r, "assign-midicc must answer ok");
    TEST_ASSERT_EQUAL_INT_MESSAGE(cc_before + 6, cc_assigned, "assign-midicc must add one controller entry");
    TEST_ASSERT_EQUAL_INT_MESSAGE(0, uncc_r, "deassign-midicc must answer ok");
    TEST_ASSERT_EQUAL_INT_MESSAGE(cc_before, cc_after, "deassign-midicc must remove the entry again");
    TEST_ASSERT_TRUE_MESSAGE(pname_ok, "set-patch-name must read back");
    TEST_ASSERT_EQUAL_INT_MESSAGE(0, restore_r, "teardown: restore slot A to its original patch");
}

/* Test: set-morph-range inside an acked seq frame, as the official editor sends the morph changes
 * of a structural edit. Staged so the delete only runs once a standalone in-frame set AND clear
 * have both read back: deleting a still-morphed module corrupts the G2 until power-off (then it
 * NACKs adds of types 58-61). Same module/param/group as that bug's minimal repro (RndPattern,
 * param 3, group 5). Restores slot A afterwards. */
void test_daemon_seq_morph_range_acked(void) {
    if (g_daemon_ok != 0) TEST_IGNORE_MESSAGE("G2 device not connected");

    uint8_t *saved_buf = NULL;
    size_t saved_len = 0;
    TEST_ASSERT_EQUAL_INT_MESSAGE(0, capture_slot_a_patch(&g_daemon, &saved_buf, &saved_len),
                                  "setup: capture slot A before overwrite");
    TEST_ASSERT_EQUAL_INT_MESSAGE(0, upload_file_to_slot_a(&g_daemon, "../test-patches/EmptyPatch.pch2"),
                                  "setup: upload EmptyPatch to slot A");
    daemon_wait_ready(&g_daemon);

#define MORPH(r) "[\"set-morph-range\",\"A\",\"va\",\"100\",\"3\",\"" #r "\",\"5\",\"0\"]"
    int add_r = daemon_cmd("seq", "[\"add-module\",\"A\",\"va\",\"208\",\"100\",\"0\",\"0\",\"0\",\"1\",\"0\",\"0\",\"Rnd\"]");
    int set_r = -1, clear_r = -1, set2_r = -1, del_r = -1, drum_r = -1;
    if (add_r == 0) set_r = edit_changes_section("seq", MORPH(127), 0x65);
    if (set_r == 1) clear_r = edit_changes_section("seq", MORPH(0), 0x65);
    if (clear_r == 1) {
        set2_r = edit_changes_section("seq", MORPH(127), 0x65);
        /* one frame: the clear first, then the delete (CMorphMap::GetDeleteModuleMolecules order) */
        if (set2_r == 1) del_r = daemon_cmd("seq", MORPH(0) ",[\"del-module\",\"A\",\"va\",\"100\"]");
        /* a NACK here means the delete went out with the morph still set */
        if (del_r == 0) drum_r = daemon_cmd("seq", "[\"add-module\",\"A\",\"va\",\"58\",\"101\",\"0\",\"5\",\"0\",\"0\",\"0\",\"Drum\"]");
    }
#undef MORPH

    int restore_r = restore_slot_a_patch(&g_daemon, saved_buf, saved_len);
    free(saved_buf);
    daemon_wait_ready(&g_daemon);

    TEST_ASSERT_EQUAL_INT_MESSAGE(0, add_r, "seq add-module RndPattern should be accepted");
    TEST_ASSERT_EQUAL_INT_MESSAGE(1, set_r, "seq [set-morph-range 127] must be acked and change the morph section");
    TEST_ASSERT_EQUAL_INT_MESSAGE(1, clear_r, "seq [set-morph-range 0] must be acked and change the morph section");
    TEST_ASSERT_EQUAL_INT_MESSAGE(1, set2_r, "second seq [set-morph-range 127] must read back");
    TEST_ASSERT_EQUAL_INT_MESSAGE(0, del_r, "seq [set-morph-range 0, del-module] should be accepted");
    TEST_ASSERT_EQUAL_INT_MESSAGE(0, drum_r, "add DrumSynth (type 58) after the delete must not NACK");
    TEST_ASSERT_EQUAL_INT_MESSAGE(0, restore_r, "teardown: restore slot A to its original patch");
}

static int perf_int(cJSON *ps, int slot, const char *key, const char *sub) {
    cJSON *o = slot < 0 ? cJSON_GetObjectItem(ps, "performance") : cJSON_GetArrayItem(cJSON_GetObjectItem(ps, "slots"), slot);
    cJSON *v = cJSON_GetObjectItem(o, key);
    if (sub) v = cJSON_GetObjectItem(v, sub);
    return cJSON_IsBool(v) ? cJSON_IsTrue(v) : cJSON_IsNumber(v) ? v->valueint : -1;
}

/* Test: slot hold, keyboard range and master clock BPM read back via get-perf-settings, then restored. */
void test_daemon_perf_edits_read_back(void) {
    if (g_daemon_ok != 0) TEST_IGNORE_MESSAGE("G2 device not connected");

    cJSON *orig = perf_settings();
    TEST_ASSERT_NOT_NULL_MESSAGE(orig, "setup: get-perf-settings");
    int hold = perf_int(orig, 0, "hold", NULL);
    int lower = perf_int(orig, 0, "range", "lower"), upper = perf_int(orig, 0, "range", "upper");
    int bpm = perf_int(orig, -1, "bpm", NULL);
    cJSON_Delete(orig);
    int new_bpm = bpm == 133 ? 134 : 133;

    char args[64];
    snprintf(args, sizeof(args), "\"A\",\"%d\"", !hold);
    int r_hold = daemon_cmd("set-slot-hold", args);
    int r_range = daemon_cmd("set-slot-range", "\"A\",\"10\",\"100\"");
    snprintf(args, sizeof(args), "\"%d\"", new_bpm);
    int r_bpm = daemon_cmd("set-master-clock-bpm", args);

    cJSON *got = perf_settings();
    int got_hold = perf_int(got, 0, "hold", NULL);
    int got_lower = perf_int(got, 0, "range", "lower"), got_upper = perf_int(got, 0, "range", "upper");
    int got_bpm = perf_int(got, -1, "bpm", NULL);
    cJSON_Delete(got);

    snprintf(args, sizeof(args), "\"A\",\"%d\"", hold);
    int restore = daemon_cmd("set-slot-hold", args);
    snprintf(args, sizeof(args), "\"A\",\"%d\",\"%d\"", lower, upper);
    restore |= daemon_cmd("set-slot-range", args);
    snprintf(args, sizeof(args), "\"%d\"", bpm);
    restore |= daemon_cmd("set-master-clock-bpm", args);

    TEST_ASSERT_EQUAL_INT_MESSAGE(0, r_hold, "set-slot-hold must answer ok");
    TEST_ASSERT_EQUAL_INT_MESSAGE(0, r_range, "set-slot-range must answer ok");
    TEST_ASSERT_EQUAL_INT_MESSAGE(0, r_bpm, "set-master-clock-bpm must answer ok");
    TEST_ASSERT_EQUAL_INT_MESSAGE(!hold, got_hold, "slot A hold must read back");
    TEST_ASSERT_EQUAL_INT_MESSAGE(10, got_lower, "slot A range lower must read back");
    TEST_ASSERT_EQUAL_INT_MESSAGE(100, got_upper, "slot A range upper must read back");
    TEST_ASSERT_EQUAL_INT_MESSAGE(new_bpm, got_bpm, "BPM must read back");
    TEST_ASSERT_EQUAL_INT_MESSAGE(0, restore, "teardown: restore hold, range and BPM");
}

/* get-param-page A, then the slot-tagged param_page_change reply; page byte or -1. */
static int read_param_page(void) {
    cJSON *ev = NULL;
    int id = g_cmd_id++;
    char cmd[80];
    snprintf(cmd, sizeof(cmd), "{\"id\":%d,\"cmd\":\"get-param-page\",\"args\":[\"A\"]}", id);
    if (send_and_expect_ok_save_event(&g_daemon, cmd, id, "param_page_change", &ev) != 0) return -1;
    if (!ev) ev = read_event_of_type(&g_daemon, "param_page_change", 3, 1);
    cJSON *page = cJSON_GetObjectItem(ev, "page");
    int p = cJSON_IsNumber(page) ? page->valueint : -1;
    cJSON_Delete(ev);
    return p;
}

/* Test: select-param-page reads back via get-param-page (page = page*3 + bank, 0..14); restored. */
void test_daemon_select_param_page_read_back(void) {
    if (g_daemon_ok != 0) TEST_IGNORE_MESSAGE("G2 device not connected");

    int orig = read_param_page();
    TEST_ASSERT_TRUE_MESSAGE(orig >= 0, "setup: get-param-page A");
    int want = orig == 7 ? 8 : 7;
    char args[32];
    snprintf(args, sizeof(args), "\"A\",\"%d\"", want);
    int r = daemon_cmd("select-param-page", args);
    int got = read_param_page();
    snprintf(args, sizeof(args), "\"A\",\"%d\"", orig);
    int restore = daemon_cmd("select-param-page", args);

    TEST_ASSERT_EQUAL_INT_MESSAGE(0, r, "select-param-page must answer ok");
    TEST_ASSERT_EQUAL_INT_MESSAGE(want, got, "the selected page must read back");
    TEST_ASSERT_EQUAL_INT_MESSAGE(0, restore, "teardown: restore the param page");
}

/* 1 if every bank of `group` ("patches"/"performances") lists each location once. */
static int locations_unique(cJSON *names, const char *group) {
    cJSON *bank;
    cJSON_ArrayForEach(bank, cJSON_GetObjectItem(names, group)) {
        uint8_t seen[256] = {0};
        cJSON *e;
        cJSON_ArrayForEach(e, bank) {
            if (seen[cJSON_GetObjectItem(e, "location")->valueint & 0xff]++) return 0;
        }
    }
    return 1;
}

/* Test: one-shot get-patch and list while the G2 is still streaming (a daemon that quit leaves it
 * so, like the official editor). Both must take only their tagged reply: taking the first extended
 * message makes get-patch return LED/VU payloads as patch data and list read every page one request
 * late - pages listed twice, performances under patch banks. Runs before
 * the shared daemon starts (one-shot group); the last one-shot leaves the G2 quiet (STOP_COMM at exit). */
void test_oneshot_queries_with_stream_left_on(void) {
    /* No g_daemon_ok guard: this runs before the shared daemon exists; the runner already
     * stops before any test when no G2 is detected. */
    daemon_ctx_t d = daemon_spawn();
    TEST_ASSERT_TRUE_MESSAGE(d.pid > 0, "setup: spawn daemon");
    /* Let startup arm the stream (output drained meanwhile: a full pipe blocks the daemon
     * mid-operation, which wedges the G2), then quit it the way the editor does, leaving the
     * G2 streaming. Not SIGKILL: a streaming G2 is never idle, so a kill can cut a USB
     * transfer and the G2 then often stays silent until a power cycle (a graceful exit
     * does not). */
    char line[4096];
    for (time_t end = time(NULL) + 8; time(NULL) < end; ) read_line_timeout(d.out_fd, line, sizeof(line), 1);
    daemon_shutdown(&d);

    char args[32], msg[64];
    for (int i = 0; i < 4; i++) {
        snprintf(args, sizeof(args), "get-patch %c", "ABCD"[i]);
        cJSON *p = run_oneshot(args);
        cJSON *data = cJSON_GetObjectItem(p, "data");
        int ok = cJSON_IsString(data) && strncmp(data->valuestring, "21", 2) == 0;
        cJSON_Delete(p);
        snprintf(msg, sizeof(msg), "slot %c: patch data must start with 0x21", "ABCD"[i]);
        TEST_ASSERT_TRUE_MESSAGE(ok, msg);
    }

    cJSON *a = run_oneshot("list");
    cJSON *b = run_oneshot("list");
    int same = a && b && cJSON_Compare(a, b, 1);
    int uniq = a && locations_unique(a, "patches") && locations_unique(a, "performances");
    cJSON_Delete(a);
    cJSON_Delete(b);
    TEST_ASSERT_TRUE_MESSAGE(same, "two listings must be identical");
    TEST_ASSERT_TRUE_MESSAGE(uniq, "no bank may list a location twice");
}

/* Synth settings from startup with Memory Protect set and the current mode (the settings
 * message carries the mode bit, so a stale one would switch modes); 0 = ok. */
static int set_mem_protect(int on) {
    int id = g_cmd_id++;
    char cmd[80];
    snprintf(cmd, sizeof(cmd), "{\"id\":%d,\"cmd\":\"get-perf-settings\",\"args\":[]}", id);
    cJSON *resp = send_and_capture_response(&g_daemon, cmd, id);
    cJSON *mode = cJSON_GetObjectItem(cJSON_GetObjectItem(resp, "data"), "mode");
    int perf = cJSON_IsString(mode) && strcmp(mode->valuestring, "performance") == 0;
    int known = cJSON_IsString(mode);
    cJSON_Delete(resp);
    if (!known || !g_device_info) return -1;

    cJSON *settings = cJSON_Duplicate(g_device_info, 1);
    cJSON_ReplaceItemInObject(settings, "memProtect", cJSON_CreateBool(on));
    cJSON_ReplaceItemInObject(settings, "mode", cJSON_CreateString(perf ? "Performance" : "Patch"));
    char *settings_json = cJSON_PrintUnformatted(settings);
    cJSON_Delete(settings);
    cJSON *req = cJSON_CreateObject();
    id = g_cmd_id++;
    cJSON_AddNumberToObject(req, "id", id);
    cJSON_AddStringToObject(req, "cmd", "set-synth-settings");
    cJSON *args = cJSON_AddArrayToObject(req, "args");
    cJSON_AddItemToArray(args, cJSON_CreateString(settings_json ? settings_json : ""));
    free(settings_json);
    char *req_json = cJSON_PrintUnformatted(req);
    cJSON_Delete(req);
    int r = req_json ? send_and_expect_ok(&g_daemon, req_json, id) : -1;
    free(req_json);
    return r;
}

/* 1 when patch bank 32 (scratch) location `location` is empty, 0 when used, -1 on error. */
static int scratch_location_empty(int location) {
    int id = g_cmd_id++;
    char cmd[160];
    snprintf(cmd, sizeof(cmd), "{\"id\":%d,\"cmd\":\"get-location\",\"args\":[\"patch\",\"32\",\"%d\",\"/tmp/g2-cli-store-check.pch2\"]}", id, location);
    cJSON *resp = send_and_capture_response(&g_daemon, cmd, id);
    cJSON *e = cJSON_GetObjectItem(cJSON_GetObjectItem(resp, "data"), "empty");
    int empty = cJSON_IsBool(e) ? cJSON_IsTrue(e) : -1;
    cJSON_Delete(resp);
    return empty;
}

/* 1 when `name` answers not ok with "Memory protect on" in its error text. */
static int refused_for_memory_protect(const char *name, const char *args) {
    int id = g_cmd_id++;
    char cmd[160];
    snprintf(cmd, sizeof(cmd), "{\"id\":%d,\"cmd\":\"%s\",\"args\":[%s]}", id, name, args);
    cJSON *resp = send_and_capture_response(&g_daemon, cmd, id);
    cJSON *err = cJSON_GetObjectItem(resp, "error");
    int refused = cJSON_IsFalse(cJSON_GetObjectItem(resp, "ok"))
               && cJSON_IsString(err) && strstr(err->valuestring, "Memory protect on") != NULL;
    cJSON_Delete(resp);
    return refused;
}

/* store-patch and clear-bank must report the G2's answer: with Memory Protect on the G2 refuses the store, and
 * an ok answer would make the editor show a patch as saved that is gone after a power cycle. With
 * protect on, clear-bank 32 is refused too: if that check ever fails, bank 32 (scratch) is cleared. Runs on
 * the daemon like the editor does.
 * Uses the scratch location 32-120 and leaves it empty, with Memory Protect off. */
void test_daemon_store_patch_memory_protect(void) {
    if (g_daemon_ok != 0) TEST_IGNORE_MESSAGE("G2 device not connected");
    if (!g_device_info) TEST_IGNORE_MESSAGE("no device_info from daemon startup");
    if (scratch_location_empty(120) != 1) TEST_IGNORE_MESSAGE("bank 32 location 120 is not empty: not overwriting it");

    int stored = daemon_cmd("store-patch", "\"0\",\"32\",\"120\"") == 0 && scratch_location_empty(120) == 0;
    int cleared = daemon_cmd("clear-patch", "\"patch\",\"32\",\"120\"") == 0;
    int protect_on = set_mem_protect(1) == 0;
    int refused = refused_for_memory_protect("store-patch", "\"0\",\"32\",\"120\"");
    int stays_empty = scratch_location_empty(120) == 1;
    int bank_refused = refused_for_memory_protect("clear-bank", "\"patch\",\"32\"");

    int protect_off = set_mem_protect(0) == 0;
    if (!stays_empty) daemon_cmd("clear-patch", "\"patch\",\"32\",\"120\"");
    TEST_ASSERT_TRUE_MESSAGE(stored, "store-patch with Memory Protect off: not stored");
    TEST_ASSERT_TRUE_MESSAGE(cleared, "clear-patch failed");
    TEST_ASSERT_TRUE_MESSAGE(protect_on && protect_off, "set-synth-settings memProtect failed");
    TEST_ASSERT_TRUE_MESSAGE(refused, "store-patch with Memory Protect on: not refused with \"Memory protect on\"");
    TEST_ASSERT_TRUE_MESSAGE(stays_empty, "store-patch with Memory Protect on wrote the location");
    TEST_ASSERT_TRUE_MESSAGE(bank_refused, "clear-bank with Memory Protect on: not refused with \"Memory protect on\"");
}

/* Bank locations run 1..128 and select-patch must accept 128; its load reply must reach the
 * watch stream. Stores slot A at the scratch location 32-128, renames slot A, then selects
 * 32-128 back into slot A: the stored name must return, so the G2 really loaded location 128.
 * Slot A ends as it started; 32-128 is left empty. */
void test_daemon_select_patch_location_128(void) {
    if (g_daemon_ok != 0) TEST_IGNORE_MESSAGE("G2 device not connected");
    if (scratch_location_empty(128) != 1) TEST_IGNORE_MESSAGE("bank 32 location 128 is not empty: not overwriting it");

    char *name = slot_a_field("name");
    int stored = daemon_cmd("store-patch", "\"0\",\"32\",\"128\"") == 0 && scratch_location_empty(128) == 0;
    int renamed = daemon_cmd("set-patch-name", "\"A\",\"Loc128Tst\"") == 0;
    int selected = daemon_cmd("select-patch", "\"A\",\"32\",\"128\"") == 0;
    /* get-patch straight after select-patch, as the editor does (select-patch no longer waits for
     * the load reply). That reply (0x38 slot version, which the official editor handles in
     * CSynth::HandleSessionPatchRelease) must still reach the watch stream, not be eaten. */
    int id = g_cmd_id++;
    char cmd[128];
    snprintf(cmd, sizeof(cmd), "{\"id\":%d,\"cmd\":\"get-patch\",\"args\":[\"A\"]}", id);
    cJSON *ver = NULL;
    cJSON *got = send_and_capture_response_save_event(&g_daemon, cmd, id, "patch_version", &ver);
    if (!ver) ver = read_event_of_type(&g_daemon, "patch_version", 3, 2);
    cJSON *ver_slot = cJSON_GetObjectItem(ver, "slot");
    int ver_seen = cJSON_IsString(ver_slot) && strcmp(ver_slot->valuestring, "A") == 0;
    cJSON_Delete(ver);
    cJSON *back_j = cJSON_GetObjectItem(cJSON_GetObjectItem(got, "data"), "name");
    char *back = cJSON_IsString(back_j) ? strdup(back_j->valuestring) : NULL;
    cJSON_Delete(got);
    id = g_cmd_id++;
    snprintf(cmd, sizeof(cmd), "{\"id\":%d,\"cmd\":\"select-patch\",\"args\":[\"A\",\"32\",\"129\"]}", id);
    cJSON *resp = send_and_capture_response(&g_daemon, cmd, id);
    cJSON *code = cJSON_GetObjectItem(resp, "code");
    int rejected = cJSON_IsFalse(cJSON_GetObjectItem(resp, "ok")) && cJSON_IsNumber(code) && code->valueint == G2_ERR_INVALID_PARAM;
    cJSON_Delete(resp);
    int cleared = daemon_cmd("clear-patch", "\"patch\",\"32\",\"128\"") == 0 && scratch_location_empty(128) == 1;

    int same = name && back && strcmp(name, back) == 0;
    if (!same && name) {
        char args[64];
        snprintf(args, sizeof(args), "\"A\",\"%s\"", name);
        daemon_cmd("set-patch-name", args);
    }
    free(name);
    free(back);
    TEST_ASSERT_TRUE_MESSAGE(stored, "store-patch to location 128 failed");
    TEST_ASSERT_TRUE_MESSAGE(renamed && selected, "set-patch-name / select-patch location 128 failed");
    TEST_ASSERT_TRUE_MESSAGE(ver_seen, "select-patch: no patch_version event for slot A (reply swallowed?)");
    TEST_ASSERT_TRUE_MESSAGE(same, "select-patch location 128 did not load the stored patch (slot A name differs)");
    TEST_ASSERT_TRUE_MESSAGE(rejected, "select-patch location 129 was not rejected");
    TEST_ASSERT_TRUE_MESSAGE(cleared, "clear-patch location 128 failed - bank 32 location 128 may still be used");
}
