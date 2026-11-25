/*
 * G2 CLI - Device API (public header)
 *
 * High-level commands for controlling the Nord G2: connect/disconnect,
 * patch retrieval, module and cable editing, parameter control, patch
 * upload, and performance mode. All operations return G2_OK (0) on
 * success or a negative G2_ERR_* code on failure.
 */

#ifndef __G2_DEVICE_H__
#define __G2_DEVICE_H__

#include <stdint.h>
#include <stddef.h>
#include <libusb.h>
#include "cJSON.h"
#include "defs.h"

/* G2 Error codes */
typedef enum {
    G2_OK = 0,
    G2_ERR = -1,
    G2_ERR_NOT_FOUND = -2,
    G2_ERR_CONNECT = -3,
    G2_ERR_RESET = -4,
    G2_ERR_CLAIM_INTERFACE = -5,
    G2_ERR_SEND = -6,
    G2_ERR_RECV = -7,
    G2_ERR_TIMEOUT = -8,
    G2_ERR_PARSE = -9,
    G2_ERR_INVALID_PARAM = -10,
    G2_ERR_FILE_OPEN     = -11,
    G2_ERR_FILE_WRITE    = -12,
    G2_ERR_NO_MEMORY     = -13,
    G2_ERR_NOT_IMPLEMENTED = -14,
    G2_ERR_TOO_LARGE       = -15,
    /* A specific USB bus/device target was set (see g2_set_target(), g2_io.h)
     * but no matching G2 was found — distinct from G2_ERR_NOT_FOUND (no
     * target set, nothing at all attached), so a multi-device daemon can
     * tell "my targeted unit vanished" apart from "nothing here". */
    G2_ERR_TARGET_NOT_FOUND = -16,
    /* The G2 answered an edit or query with a NACK (0x7E): the edit was not applied / no reply. */
    G2_ERR_REJECTED = -17,
} g2_error_t;

/* Human-readable text for a g2_error_t, for callers that surface failures to
 * the user (the daemon puts it in its error replies). Never NULL. */
const char *g2_error_string(int code);

/* Output format types */
typedef enum {
    OUTPUT_DEFAULT,
    OUTPUT_JSON,
} output_format_t;

/* G2 Device handle */
typedef struct {
    libusb_context *ctx;
    libusb_device_handle *handle;
    int interface_claimed;
} g2_device_t;

/* Error callback — set via g2_set_error_callback().
 * When set, errors are passed to the callback instead of printed to stderr. */
typedef void (*g2_error_cb_t)(const char *msg, void *ctx);
void g2_set_error_callback(g2_error_cb_t cb, void *ctx);

/* Batch operation descriptor: one USB sub-command with pre-built payload bytes.
 * Used by g2_batch_ops() to send multiple mutations in a single USB frame. */
typedef struct {
    uint8_t        cmd;
    const uint8_t *payload;
    int            len;
} G2Op;

/* Initialize device library */
int g2_init(void);

/* Cleanup device library */
void g2_exit(void);

/* List all USB devices (debug) */
int g2_list_devices(void);

/* List all USB devices as JSON; returns a cJSON object with "all", "g2_count", "chosen" */
cJSON *g2_list_devices_json(void);

/* Connect to G2 (auto-detect) */
int g2_connect(void);

/* Connect silently (for JSON output mode) */
int g2_connect_silent(void);

/* Disconnect from G2 */
int g2_disconnect(void);

/* Check if connected */
int g2_is_connected(void);

/* Send/receive operations */
int g2_send_command(uint8_t *data, int length);
int g2_recv_response(uint8_t *buffer, int size, int timeout_ms);

/* List filter options */
#define LIST_FILTER_ALL            0
#define LIST_FILTER_PATCHES        1
#define LIST_FILTER_PERFORMANCES   2

/* Send CMD_INIT (0x80) — step 1 of the startup sequence.
 * Resets G2 patch version counters. Returns G2_OK on success. */
int g2_send_init(void);

/* Query commands - return cJSON* on success, NULL on error */
/* Caller is responsible for freeing the returned cJSON* */
cJSON *g2_startup(void);
cJSON *g2_device_info(int debug);
/* mode=1 → performance JSON, mode=0 → patch JSON */
cJSON *query_synth_settings(const char *type);
cJSON *query_perf_settings(int mode, const char *type);
/* Connects if needed, queries the current mode, adds "mode": "performance"|"patch" */
cJSON *g2_get_perf_settings(void);
cJSON *g2_get_patch(const char *slot_str);
cJSON *g2_get_patch_file(const char *slot_str, const char *filename);
/* When return_bytes is set, filename may be NULL: the .prf2 is assembled in memory
 * as usual but never written to disk, and the result carries it as a base64 "data"
 * field instead of a "file" path (used by get-perf-file-buf to avoid a disk round
 * trip when the caller only wants the bytes). */
cJSON *g2_get_perf_file(const char *filename, int return_bytes);
cJSON *g2_get_resources(const char *slot_str); /* returns {"va":[...], "fx":[...]} */
cJSON *g2_get_current_note(const char *slot_str); /* returns a hex string "69..." (C_CURRENT_NOTE_2 chunk) */
cJSON *g2_list(int filter, int bank_filter);

/* Control commands */
int g2_select_slot(const char *slot_str);
int g2_switch_slot(const char *slot_str);
int g2_select_variation(int variation, int slot);

/* Cable commands: slot 0-3, location 0=fx/1=va, color 0-6,
 * con_type 0=input/1=output, con_id 0-63 */
int g2_add_cable(int slot, int location, int color,
                 int from_mod, int from_con_type, int from_con_id,
                 int to_mod,   int to_con_type,   int to_con_id);
int g2_del_cable(int slot, int location,
                 int from_mod, int from_con_type, int from_con_id,
                 int to_mod,   int to_con_type,   int to_con_id);
int g2_set_cable_color(int slot, int location, int color,
                       int from_mod, int from_con_type, int from_con_id,
                       int to_mod,   int to_con_type,   int to_con_id);

/* Module commands: slot 0-3, location 0=fx/1=va */
int g2_del_module(int slot, int location, int module_id);
int g2_move_module(int slot, int location, int module_id, int col, int row);
int g2_add_module(int slot, int location, int type_id, int module_id,
                  int col, int row, int color, int muta_lock,
                  int num_modes, const int *mode_vals,
                  int num_params, const int *param_vals,
                  const char *name);

/* Set module color: slot 0-3, location 0=fx/1=va, color 0-6 */
int g2_set_module_color(int slot, int location, int module_id, int color);

/* Whole .pch2-style sections ([type][len16][data]...) sent as one slot edit (Patch Mutator audition) */
int g2_send_sections(int slot, const uint8_t *buf, size_t len);

/* Patch Mutator "Exclude From Mutation": slot 0-3, location 0=fx/1=va, locked 0/1 */
int g2_set_mutation_lock(int slot, int location, int module_id, int locked);
/* Set module uprate (audio-rate promotion): slot 0-3, location 0=fx/1=va, uprate 0-1 */
int g2_set_module_uprate(int slot, int location, int module_id, int uprate);

/* Set module label: slot 0-3, location 0=fx/1=va, label max 16 chars */
int g2_set_module_label(int slot, int location, int module_id, const char *label);

/* Set ALL labelled params of a module in one message (the device replaces the module's whole label
 * list, so a message naming one param blanks the module's others). location 0=fx/1=va/2=patch
 * (morph groups). tok = groups of
 * "<param-idx> <count> <label>*count", labels max 7 chars. */
int g2_set_module_labels(int slot, int location, int module_id, int ntok, const char **tok);

/* Set module mode: slot 0-3, location 0=fx/1=va, param index, value */
int g2_set_module_mode(int slot, int location, int module_id, int param, int val);

/* Payload builders: fill op->cmd/payload/len from typed C args into caller-supplied buf.
 * Cable builders include the output→input connector swap. Used by both single-op
 * functions (which then call send_slot) and execute_seq (which batches into one frame). */
void g2_build_del_cable_op(G2Op *op, uint8_t *buf, int loc,
    int fm, int fct, int fci, int tm, int tct, int tci);
void g2_build_add_cable_op(G2Op *op, uint8_t *buf, int loc, int color,
    int fm, int fct, int fci, int tm, int tct, int tci);
void g2_build_set_cable_color_op(G2Op *op, uint8_t *buf, int loc, int color,
    int fm, int fct, int fci, int tm, int tct, int tci);
void g2_build_del_module_op(G2Op *op, uint8_t *buf, int loc, int module_id);
void g2_build_assign_knob_op(G2Op *op, uint8_t *buf, int loc, int module_id, int param_idx, int slot_index, int is_led);
void g2_build_deassign_knob_op(G2Op *op, uint8_t *buf, int slot_index);
void g2_build_assign_global_knob_op(G2Op *op, uint8_t *buf, int target_slot, int loc, int module_id, int param_idx, int slot_index, int is_led);
void g2_build_deassign_global_knob_op(G2Op *op, uint8_t *buf, int slot_index);
void g2_build_move_module_op(G2Op *op, uint8_t *buf, int loc,
    int module_id, int col, int row);
int  g2_build_add_module_op(G2Op *op, uint8_t *buf, int loc,
    int type_id, int module_id, int col, int row, int color, int muta_lock,
    int num_modes, const int *mode_vals, const char *name);
void g2_build_set_module_color_op(G2Op *op, uint8_t *buf,
    int loc, int module_id, int color);
void g2_build_set_mutation_lock_op(G2Op *op, uint8_t *buf,
    int loc, int module_id, int locked);
void g2_build_set_module_uprate_op(G2Op *op, uint8_t *buf,
    int loc, int module_id, int uprate);
void g2_build_set_module_label_op(G2Op *op, uint8_t *buf,
    int loc, int module_id, const char *label);

/* Builds SET_PARAM_LABEL with all of a module's labelled params; see g2_set_module_labels. */
#define G2_MODULE_LABELS_BUFSZ 258  /* 3-byte header + 255-byte module_len */
int g2_build_set_module_labels_op(G2Op *op, uint8_t *buf,
    int loc, int module_id, int ntok, const char **tok);

/* Send multiple patch mutations as a single compound USB frame.
 * All ops must target the same slot. Version is fetched once; drain+delay happen once. */
int g2_batch_ops(int slot, const G2Op *ops, int n_ops);

/* Patch browser commands */
int g2_select_patch(int slot, int bank, int location);
int g2_select_perf(int bank, int location);
int g2_store_patch(int slot, int bank, int location);
int g2_clear_patch(int type, int bank, int location);
int g2_clear_bank(int type, int bank, int from_loc, int to_loc);
int g2_upload_patch(int slot, const char *filepath);
int g2_upload_perf(const char *filepath);
int g2_upload_patch_buf(int slot, const uint8_t *data, size_t len);
int g2_upload_perf_buf(const uint8_t *data, size_t len);

/* Synth settings: takes a cJSON params object matching the JSON emitted by
 * build_synth_bulk_json (synthName, midi, tuning, pedal, memProtect, etc.) */
int g2_set_synth_settings(cJSON *params);

/* Performance mode and name */
int g2_set_perf_mode(int mode, int shift);
int g2_set_perf_name(const char *name);

/* Patch name: slot 0-3, name max 16 chars */
int g2_set_patch_name(int slot, const char *name);

/* Patch description: slot 0-3, pre-encoded bitstream bytes */
int g2_set_patch_description(int slot, const uint8_t *data, int len);

/* No g2_set_patch_notes(): confirmed (twice, both hanging the G2) there is no standalone live
 * SET for patch notes in the real protocol — notes only ever reach hardware embedded in a full
 * patch write (see g2_upload_patch / set-patch-description's own comment). Three independent
 * sources agree: the decompiled official editor, the Delphi reference, and chrispurusha/G2-Edit
 * (a real, hardware-tested community editor) all only ever send 0x6f as part of a full patch
 * dump/upload, never standalone. Do not reintroduce a standalone attempt. */

/* Voice mode/count: slot 0-3. These call g2_get_patch internally (read-modify-write);
 * use set-patch-description directly when an editor has the patch loaded. */
int g2_set_voice_mode(int slot, int mode);    /* monopoly: 0=poly 1=mono 2=legato 3=slgt */
int g2_set_voice_count(int slot, int count);  /* voices: 1-32 */

/* Master clock: run=0/1, bpm=30-240 */
int g2_set_master_clock_run(int run);
int g2_set_master_clock_bpm(int bpm);

/* Parameter Pages knob-assign source toggle (Patch vs Global) — the SHIFT+GLOBAL front-panel
 * combo, sub-mode 0x02 of the same 0x3F opcode as the master clock commands above; system-wide,
 * not per-slot. Confirmed against real hardware 2026-08-28 (see g2_events.c's 0x3F case). */
int g2_set_knob_source(int is_global);

/* Virtual Keyboard note on/off: note=0-127, on=0/1. System-wide, no slot — the synth routes the
 * note via its own current keyboard assignment. No velocity: the protocol doesn't carry one. */
int g2_play_note(int note, int on);

/* Param commands */
int g2_set_param(int slot, int location, int module_id,
                 int param_idx, int value, int variation);
int g2_copy_variation(int slot, int from_var, int to_var);

/* Moves the hardware panel's cursor to a param (SUB_COMMAND_SEL_PARAM, 0x2F) — the
 * outgoing half of the same message the G2 sends back when its own panel buttons move
 * the cursor (decoded as the "selected_param" watch event, see g2_events.c). */
int g2_select_param(int slot, int location, int module_id, int param_idx);

/* MIDI CC assignment commands */
int g2_assign_midicc(int slot, int location, int module_id, int param_idx, int cc_num);
int g2_deassign_midicc(int slot, int cc_num);

/* Batch MIDI CC commands — pack N sub-commands into one USB frame */
typedef struct { int location, module_id, param_idx, cc_num; } G2MidiCCEntry;
int g2_assign_midicc_batch(int slot, const G2MidiCCEntry *entries, int count);
int g2_deassign_midicc_batch(int slot, const int *cc_nums, int count);

/* Parameter Pages knob assignment (S_ASSIGN_KNOB=0x25 / S_DEASSIGN_KNOB=0x26). slot_index is the
 * knob's address 0-119. Payload layout is inferred from the Delphi reference source; both calls
 * were confirmed on real hardware (2026-08-28) to be accepted (generic embedded ACK, no error),
 * but the front panel never echoes 0x25/0x26 itself (see g2_events.c's 0x74 case), so the exact
 * field-level semantics (which byte lands on which knob) haven't been independently re-verified
 * against the decompiled CMKnobAssign::WriteStream bit layout — worth a visual spot-check. */
int g2_assign_knob(int slot, int location, int module_id, int param_idx, int slot_index, int is_led);
int g2_deassign_knob(int slot, int slot_index);

/* Select the front-panel Parameter Page (S_SEL_PARAM_PAGE=0x2d, CMParameterPageFocus). page_id
 * packs both selectors into one byte: page_id = page*3 + bank, i.e. page_id/3 = Page A-E (0-4)
 * and page_id%3 = Bank 1-3 (0-2). Valid range 0-14. Confirmed against the decompiled Clavia
 * editor (G2Editor.c CMParameterPageFocus::WriteStream / G2Demo.c GetPageId). */
int g2_select_param_page(int slot, int page_id);

/* Ask the G2 which Parameter Page it is showing (Q_PARAM_PAGE=0x58, CMParameterPageFocusRequest,
 * slot-scoped). No direct return value: the reply is the 0x2D message, which the listener turns
 * into a param_page_change event. */
int g2_request_param_page(int slot);

/* Global Parameter Pages twin (Q_GLOBAL_PAGE=0x59); the reply is a 0x1E message (global_page_change). */
int g2_request_global_page(int slot);

/* Global Parameter Pages siblings of the three functions above (S_ASS_GLOBAL_KNOB=0x1c /
 * S_DEASS_GLOB_KNOB=0x1d / S_SEL_GLOBAL_PAGE=0x1e), plus a bulk fetch (Q_GLOBAL_KNOBS=0x5e).
 * See g2_assign_global_knob's comment in g2_device.c for the payload layout, provenance, and
 * the UNVERIFIED-against-real-hardware caveat that applies to this whole family. */
int g2_assign_global_knob(int slot, int target_slot, int location, int module_id, int param_idx, int slot_index, int is_led);
int g2_deassign_global_knob(int slot, int slot_index);
int g2_select_global_page(int slot, int page_id);
/* System-wide, unlike the three above — no transport slot needed (see g2_device.c). */
cJSON *g2_get_global_knobs(void);

/* Morph group assignment (S_SET_MORPH_RANGE, 0x43). A param counts as assigned to
 * morph_group purely because range != 0 — setting range to 0 deassigns it. */
int g2_set_morph_range(int slot, int location, int module_id, int param_idx,
                        int morph_group, int range, int variation);

/* Batch morph-range commands — one daemon call sends N individual WRITE_NO_RESP
 * messages (not a COMMAND_REQ compound frame; see g2_set_morph_range). */
typedef struct { int location, module_id, param_idx, morph_group, range, variation; } G2MorphEntry;
int g2_set_morph_range_batch(int slot, const G2MorphEntry *entries, int count);

/* Version cache: patch version per slot (0-3 = A-D), 0 = unknown.
 * Updated by g2_get_patch, watch loop patch_version events, and g2_select_variation.
 * Invalidated on version_update all-slots event. */
extern uint8_t g2_slot_version[4];
/* 1 = the G2 answered a version query with 0, so g2_slot_version[] == 0 is a known value
 * rather than "unknown". Invalidated together with g2_slot_version. */
extern uint8_t g2_slot_version_zero[4];
extern uint8_t g2_perf_version_cache;

/* Slot active/key: read-modify-write on C_PERF_SETTINGS (0x11).
 * slot_idx 0-3 (A-D), value 0 or 1. */
int g2_set_slot_enabled(int slot_idx, int value);
int g2_set_slot_key(int slot_idx, int value);
int g2_set_slot_hold(int slot_idx, int value);
int g2_set_slot_range(int slot_idx, int lower, int upper);
int g2_set_rangeEnable(int value);

/* Controller and Bank operations */
/* Send all MIDI Controller values to MIDI OUT for all slots */
int g2_send_controller_snapshot(void);

/* Dump patch as MIDI SYSEX - transmits complete patch in slot as SYSEX dump */
int g2_dump_patch(int slot);

/* Get bank from device - reads every location of a bank from flash and saves
 * each occupied one to disk as a .pch2 (patch) or .prf2 (performance) file,
 * plus a .pchList index.
 * type: 0 = patch (banks 1-32), 1 = performance (banks 1-8)
 * folder: destination folder for saved files
 * name: optional base name for the .pchList file (default: PatchBank)
 * Returns a summary object (written/empty/corrupt counts) on success, NULL on failure. */
cJSON *g2_get_bank(int type, int bank, const char *folder, const char *name);

/* Send bank to device - uploads bank data to G2
 * WARNING: This OVERWRITES the entire target bank! Locations with no matching
 * source entry are cleared, not left untouched.
 * type_str: "patch" or "performance"
 * source_type: "pchList" or "folder" - the source of the bank data
 * source_path: path to the .pchList file or folder
 * bank: target bank number (1-32 for patches, 1-8 for performances)
 * Returns a summary object (written/cleared/failed counts) on success, NULL on failure. */
cJSON *g2_send_bank(const char *type_str, const char *source_type, const char *source_path, int bank);

/* Single flash locations, same flash-dump protocol as get-bank/send-bank.
 * type: 0 = patch (banks 1-32), 1 = performance (banks 1-8); location: 1-128.
 * get-location writes the entry to `file` (.pch2/.prf2) and returns
 * {name, empty, corrupt} - no file is written for an empty/corrupt entry.
 * put-location writes `file` to the location under `name` (NULL = derived from
 * the file name) and returns {name}. Both return NULL on failure. */
cJSON *g2_get_location(int type, int bank, int location, const char *file);
cJSON *g2_put_location(int type, int bank, int location, const char *file, const char *name);

/* send-bank internals, exposed only so unit tests can exercise them directly
 * (see test_bank_source.c) - not part of the day-to-day CLI surface. */
typedef struct {
    int location;            /* 1-128 */
    char filepath[1024];
} bank_entry_t;

void sanitize_filename(const char *name, char *out, size_t outSize);
int parse_pchlist(const char *pchListPath, int type, bank_entry_t *entries, int maxEntries);
int scan_bank_folder(const char *folderPath, int type, bank_entry_t *entries, int maxEntries);
int build_flash_dump_raw_frame(int type, int bank0, int location0, const char *name,
                                const uint8_t *frame_data, size_t frame_len,
                                uint8_t *out, size_t out_cap);

#endif /* __G2_DEVICE_H__ */