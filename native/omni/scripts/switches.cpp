// Private scheduler-only ETW session for the disposable Actions VM.
// No command lines, stacks, file/network events or machine-wide configuration changes.
#define NOMINMAX
#define _WIN32_WINNT 0x0A00
#include <windows.h>
#include <evntrace.h>
#include <evntcons.h>
#include <tlhelp32.h>
#include <cstdio>
#include <cstddef>
#include <cwctype>
#include <cstring>
#include <cwchar>
#include <map>
#include <string>
#include <vector>
#pragma comment(lib, "advapi32.lib")

static constexpr GUID sessionId = {0x5b063dd2,0x2255,0x40c6,{0xb5,0x28,0x6c,0x9e,0x8c,0xab,0x33,0x73}};
static constexpr GUID threadId = {0x3d6fa8d1,0xfe05,0x11d0,{0x9d,0xda,0,0xc0,0x4f,0xd7,0xba,0x7c}};
static constexpr wchar_t session[] = L"OmniK4ThreadStudy";
struct Properties {
    EVENT_TRACE_PROPERTIES p;
    wchar_t name[256];
    wchar_t path[1024];
};

static int control(bool start, const wchar_t* path) {
    Properties props{};
    auto& p = props.p;
    p.Wnode.BufferSize = sizeof(props);
    p.Wnode.Guid = sessionId;
    p.Wnode.Flags = WNODE_FLAG_TRACED_GUID;
    p.Wnode.ClientContext = 1; // QPC
    p.LogFileMode = EVENT_TRACE_SYSTEM_LOGGER_MODE | EVENT_TRACE_FILE_MODE_SEQUENTIAL;
    p.MaximumFileSize = 512;
    p.BufferSize = 128;
    p.MinimumBuffers = 32;
    p.MaximumBuffers = 128;
    p.EnableFlags = EVENT_TRACE_FLAG_THREAD | EVENT_TRACE_FLAG_CSWITCH | EVENT_TRACE_FLAG_DISPATCHER;
    p.LoggerNameOffset = offsetof(Properties,name);
    p.LogFileNameOffset = offsetof(Properties,path);
    if (start && wcscpy_s(props.path, path)) return 2;
    TRACEHANDLE h{};
    ULONG status = start ? StartTraceW(&h,session,&p) :
        ControlTraceW(0,session,&p,EVENT_TRACE_CONTROL_STOP);
    fprintf(stderr,"ETW %s status=%lu eventsLost=%lu buffersLost=%lu\n",
        start?"start":"stop",status,p.EventsLost,p.LogBuffersLost);
    return status || p.EventsLost || p.LogBuffersLost ? 3 : 0;
}

static std::map<ULONG,ULONG> owners;
static unsigned long long count;
static FILE* output;
static ULONG owner(ULONG tid) {
    if (tid==0) return 0;
    auto it = owners.find(tid);
    return it==owners.end()? MAXDWORD : it->second;
}

static void WINAPI record(EVENT_RECORD* e) {
    auto& h = e->EventHeader;
    if (!IsEqualGUID(h.ProviderId,threadId) || e->UserDataLength<8) return;
    auto data = static_cast<const unsigned char*>(e->UserData);
    ULONG a,b;
    memcpy(&a,data,4);
    memcpy(&b,data+4,4);
    const int op = h.EventDescriptor.Opcode;
    if (op==1 || op==3) { owners[b]=a; return; }
    if (op==2) { owners.erase(b); return; }
    if (op!=36 || e->UserDataLength<16) return;
    ++count;
    fprintf(output,"%lld %u %lu %lu %lu %lu %u %u %u %u\n",
        h.TimeStamp.QuadPart,(unsigned)e->BufferContext.ProcessorNumber,
        b,owner(b),a,owner(a),data[12],data[14],data[9],data[8]);
}

static int consume(wchar_t* path,const wchar_t* table) {
    EVENT_TRACE_LOGFILEW file{};
    file.LogFileName = path;
    file.ProcessTraceMode = PROCESS_TRACE_MODE_EVENT_RECORD | PROCESS_TRACE_MODE_RAW_TIMESTAMP;
    file.EventRecordCallback = record;
    auto handle = OpenTraceW(&file);
    if (handle == INVALID_PROCESSTRACE_HANDLE) {
        fprintf(stderr,"OpenTrace failed %lu\n",GetLastError());
        return 4;
    }
    if (_wfopen_s(&output,table,L"wb")) return 5;
    auto result = ProcessTrace(&handle,1,nullptr,nullptr);
    CloseTrace(handle);
    auto bad = ferror(output);
    auto end = fclose(output);
    auto hz = file.LogfileHeader.PerfFreq.QuadPart;
    fprintf(stderr,"ProcessTrace result=%lu count=%llu lost=%lu hz=%lld\n",
        result,count,file.LogfileHeader.EventsLost,hz);
    if (bad || end || result || file.LogfileHeader.EventsLost || !count || hz<=0) return 6;
    printf("%lld\n",hz);
    return 0;
}

static int names() {
    auto handle = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS,0);
    if (handle == INVALID_HANDLE_VALUE) return 7;
    PROCESSENTRY32W entry{};
    entry.dwSize=sizeof(entry);
    if (!Process32FirstW(handle,&entry)) return 8;
    do {
        std::string name;
        for (auto* p=entry.szExeFile; *p; ++p) {
            if (iswalnum(*p) && *p<128 || *p==L'.' || *p==L'-' || *p==L'_') name+=char(*p);
        }
        printf("%lu %s\n",entry.th32ProcessID,name.c_str());
    } while (Process32NextW(handle,&entry));
    CloseHandle(handle);
    return 0;
}

int wmain(int argc,wchar_t** argv) {
    if (argc==2 && !wcscmp(argv[1],L"names")) return names();
    if (argc==3 && !wcscmp(argv[1],L"start")) return control(true,argv[2]);
    if (argc==3 && !wcscmp(argv[1],L"stop")) return control(false,argv[2]);
    if (argc==4 && !wcscmp(argv[1],L"consume")) return consume(argv[2],argv[3]);
    return 1;
}
