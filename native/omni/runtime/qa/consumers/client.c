// C11 consumer. Assert the independently specified v1 prefix, not just symbol presence.
#include <stddef.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>
#include "catalog.h"

_Static_assert(sizeof(hugr_fabric_ref) == 8, "reference width");
_Static_assert(sizeof(hugr_fabric_status) == 4, "status width");
_Static_assert(sizeof(hugr_fabric_api_info_v1) == 32, "64-bit descriptor");
_Static_assert(offsetof(hugr_fabric_api_info_v1, capabilities) == 16, "capability word");
_Static_assert(offsetof(hugr_fabric_api_info_v1, table) == 24, "table pointer");
_Static_assert(sizeof(hugr_fabric_bytes) == 16, "native length");
_Static_assert(sizeof(hugr_fabric_completion) == 32, "completion width");
_Static_assert(offsetof(hugr_fabric_completion, result) == 16, "result position");
_Static_assert(offsetof(hugr_fabric_completion, code) == 28, "completion status");
_Static_assert(sizeof(hugr_fabric_api_v1) == 44 * sizeof(void (*)(void)), "frozen v1 slots");
_Static_assert(offsetof(hugr_fabric_api_v1, run_start) == 8 * sizeof(void (*)(void)), "run slot");
_Static_assert(offsetof(hugr_fabric_api_v1, output_open_start) == 43 * sizeof(void (*)(void)), "last slot");

#define CHECK(expr) do { if (!(expr)) { fprintf(stderr, "C ABI assertion failed at line %d: %s\n", __LINE__, #expr); return 1; } } while (0)

static hugr_fabric_bytes text(const char *str) {
    return (hugr_fabric_bytes){ .data = (const uint8_t *)str, .len = strlen(str) };
}

// All request storage here is borrowed only until run_start returns.
static int submit(const hugr_fabric_api_v1 *api, hugr_fabric_context ctx, const char *fixture,
                  unsigned id, hugr_fabric_operation *op) {
    hugr_fabric_bytes args[] = {text("out=\\x00\\xff"), text("err=why"), text("exit=7")};
    if (id == 2) args[0] = text("out=abcdef");
    if (id == 3) args[0] = text("hang");
    hugr_fabric_command_spec cmd = {
        .struct_size = sizeof(cmd), .flags = HUGR_FABRIC_COMMAND_BINARY_OUTPUT | HUGR_FABRIC_COMMAND_HAS_TIMEOUT,
        .timeout_ns = UINT64_C(15000000000), .program = text(fixture), .args = args, .arg_count = id == 1 ? 3 : 1
    };
    hugr_fabric_run_request request = { .struct_size = sizeof(request), .command = &cmd };
    if (id == 2) {
        request.flags = HUGR_FABRIC_RUN_HAS_MAX_OUTPUT;
        request.max_output_bytes = 3;
    }
    hugr_fabric_result error = 0;
    CHECK(api->run_start(ctx, id, &request, op, &error) == HUGR_FABRIC_STATUS_OK);
    CHECK(*op && !error);
    return 0;
}

static int consume(const hugr_fabric_api_v1 *api, const hugr_fabric_completion *item) {
    hugr_fabric_result_view view = { .struct_size = 4 };
    CHECK(api->result_view(item->result, &view) == HUGR_FABRIC_STATUS_INSUFFICIENT_SPACE);
    view.struct_size = sizeof(view);
    CHECK(api->result_view(item->result, &view) == HUGR_FABRIC_STATUS_OK);
    CHECK(view.kind == item->kind);
    const hugr_fabric_run_outcome *out = view.value;
    if (item->correlation == 3) {
        CHECK(item->code == HUGR_FABRIC_ERROR_ABORTED);
        CHECK(view.error && view.error->code == item->code);
    } else {
        CHECK(view.kind == HUGR_FABRIC_KIND_RUN && out && out->exit);
        CHECK(out->format == HUGR_FABRIC_FORMAT_BYTES);
        CHECK(out->stdout_data.data);
        if (item->correlation == 1) {
            CHECK(!view.error && !item->code && out->exit->exit_code == 7);
            CHECK(out->exit->reason == HUGR_FABRIC_EXIT_REASON_EXIT);
            CHECK(out->stdout_data.len == 2 && !memcmp(out->stdout_data.data, "\x00\xff", 2));
            CHECK(out->stderr_data.len == 3 && out->stderr_data.data && !memcmp(out->stderr_data.data, "why", 3));
        } else {
            CHECK(item->code == HUGR_FABRIC_ERROR_OUTPUT_LIMIT);
            CHECK(view.error && view.error->code == item->code && view.error->message.len);
            CHECK(out->stdout_data.len == 3 && !memcmp(out->stdout_data.data, "abc", 3));
        }
    }
    CHECK(api->release(item->result) == HUGR_FABRIC_STATUS_OK);
    CHECK(api->release(item->result) == HUGR_FABRIC_STATUS_INVALID_REFERENCE);
    return 0;
}

static int runs(const hugr_fabric_api_v1 *api, hugr_fabric_context ctx, const char *fixture) {
    hugr_fabric_operation ops[4] = {0};
    unsigned seen = 0;
    for (unsigned id = 1; id <= 3; ++id) CHECK(!submit(api, ctx, fixture, id, &ops[id]));
    CHECK(api->operation_cancel(ctx, ops[3]) == HUGR_FABRIC_STATUS_OK);
    for (unsigned i = 0; i < 3; ++i) {
        size_t count = 0, needed = 0;
        hugr_fabric_completion item = {0};
        CHECK(api->wait(ctx) == HUGR_FABRIC_STATUS_OK);
        CHECK(api->take(ctx, &item, 1, 0, &count, &needed) == HUGR_FABRIC_STATUS_OK);
        CHECK(!count && needed > 0);
        CHECK(api->take(ctx, &item, 1, needed, &count, &needed) == HUGR_FABRIC_STATUS_OK);
        CHECK(count == 1 && !needed && item.correlation >= 1 && item.correlation <= 3);
        unsigned id = (unsigned)item.correlation;
        CHECK(item.result && item.operation == ops[id] && !(seen & (1u << id)));
        seen |= 1u << id;
        CHECK(!consume(api, &item));
    }
    CHECK(seen == 14);
    return 0;
}

static int check_version(uint32_t major, const char *fixture) {
    hugr_fabric_api_info_v1 info = { .struct_size = sizeof(info), .table = &major };
    uint32_t status = hugr_fabric_get_api_v1(major, &info);
    if (info.abi_major != 1 || info.struct_size != sizeof(info)) return 10;
    if (major != 1) {
        if (status != 2 || info.table || info.table_size || info.capabilities) return 11;
        return 0;
    }
    if (status || !info.table || info.table_size < sizeof(hugr_fabric_api_v1)) return 12;
    const hugr_fabric_api_v1 *api = info.table;
    if (!api->context_open || !api->run_start || !api->release || !api->output_open_start) return 13;
    hugr_fabric_context_options options = { .struct_size = sizeof(options), .path_format = HUGR_FABRIC_PATH_FORMAT_UTF8 };
    hugr_fabric_context context = 0;
    hugr_fabric_result error = 0;
    if (api->context_open(&options, &context, &error) != 0 || context == 0 || error != 0) return 14;
    CHECK(!runs(api, context, fixture));
    if (api->context_close(context) != 0 || api->release(context) != 0) return 15;
    if (api->release(context) != HUGR_FABRIC_STATUS_INVALID_REFERENCE) return 16;
    return 0;
}

int main(int argc, char **argv) {
    CHECK(argc == 2);
    hugr_fabric_api_info_v1 info = { .struct_size = 4 };
    if (hugr_fabric_get_api_v1(1, &info) != 1) return 1;
    if (hugr_fabric_get_api_v1(1, NULL) != 1) return 2;
    int error = check_version(99, argv[1]);
    return error ? error : check_version(1, argv[1]);
}
