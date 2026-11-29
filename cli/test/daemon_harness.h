/*
 * G2 CLI - shared daemon test harness
 *
 * Spawn/teardown and JSON send/receive helpers for driving a `g2-cli --json
 * daemon` subprocess from a test. Shared by test_daemon.c (fast suite) and
 * test_bank_transfer.c (slow suite) so both talk to the daemon the same way
 * a real client (the Electron app) does, instead of a test-only direct-USB
 * shortcut.
 */

#ifndef DAEMON_HARNESS_H
#define DAEMON_HARNESS_H

#include <stddef.h>
#include <stdint.h>
#include <sys/types.h>
#include "cJSON.h"

typedef struct {
    int in_fd;
    int out_fd;
    pid_t pid;
} daemon_ctx_t;

/* Read one newline-terminated line from fd. Returns byte count or -1 on timeout/error. */
int read_line_timeout(int fd, char *buf, int bufsize, int timeout_sec);

/* Read lines until one has "type":expected_type, or until timeout_sec elapses overall
 * (each individual line waits up to line_timeout_sec). Returns parsed cJSON or NULL on
 * timeout. Caller cJSON_Delete()s the result. */
cJSON *read_event_of_type(daemon_ctx_t *d, const char *expected_type,
                           int timeout_sec, int line_timeout_sec);

/* Spawn daemon subprocess. Returns context with fds and pid. */
daemon_ctx_t daemon_spawn(void);

/* Spawn daemon subprocess pinned to one specific USB bus/device address (see
 * g2_list_devices_json()'s "bus"/"device" fields) — for multi-device tests where
 * more than one G2 is attached and each daemon must stay on its own unit. */
daemon_ctx_t daemon_spawn_bus_device(int bus, int device);

/* Shutdown daemon: close stdin (EOF), drain pipe until daemon exits, reap. */
void daemon_shutdown(daemon_ctx_t *d);

/* Send JSON command, skip watch events, return 0 if response has "ok":true for expected_id. */
int send_and_expect_ok(daemon_ctx_t *d, const char *json, int expected_id);

/* Like send_and_expect_ok, but returns the full response object for expected_id instead of
 * just ok/-1. Caller cJSON_Delete()s the result. */
cJSON *send_and_capture_response(daemon_ctx_t *d, const char *json, int expected_id);

/* Like send_and_capture_response but also captures the first event matching capture_type.
 * Caller cJSON_Delete()s *captured. */
cJSON *send_and_capture_response_save_event(daemon_ctx_t *d, const char *json, int expected_id,
                                            const char *capture_type, cJSON **captured);

/* Like send_and_expect_ok but also captures the first event matching capture_type.
 * Caller cJSON_Delete()s *captured. */
int send_and_expect_ok_save_event(daemon_ctx_t *d, const char *json,
                                   int expected_id, const char *capture_type,
                                   cJSON **captured);

/* Poll (get-patch A) until the G2 answers again after an upload/edit; 0 = ready, -1 = gave up. */
int daemon_wait_ready(daemon_ctx_t *d);

/* Run `build/bin/g2-cli --json <args>` (one-shot, via the shell: quote args yourself) and parse its
 * stdout. NULL if it printed no JSON. Caller cJSON_Delete()s the result. */
cJSON *run_oneshot(const char *args);

/* Base64-encode bytes for daemon JSON args (the daemon side only decodes).
 * Returns a malloc'd, NUL-terminated string, or NULL on allocation failure. */
char *base64_encode(const uint8_t *data, size_t len);

#endif
