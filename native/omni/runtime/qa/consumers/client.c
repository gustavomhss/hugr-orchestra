// C11 consumer. Assert the independently specified v1 prefix, not just symbol presence.
#include <stddef.h>
#include <stdint.h>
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

static int check_version(uint32_t major) {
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
    if (api->context_close(context) != 0 || api->release(context) != 0) return 15;
    if (api->release(context) != HUGR_FABRIC_STATUS_INVALID_REFERENCE) return 16;
    return 0;
}

int main(void) {
    hugr_fabric_api_info_v1 info = { .struct_size = 4 };
    if (hugr_fabric_get_api_v1(1, &info) != 1) return 1;
    if (hugr_fabric_get_api_v1(1, NULL) != 1) return 2;
    int error = check_version(99);
    return error ? error : check_version(1);
}
