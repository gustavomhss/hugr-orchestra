"""Exact adapt_delta function retained from the qualified r11 transport source."""

def replace_once(source, old, new, label):
    if source.count(old) != 1:
        raise ValueError("Source anchor differs: " + label)
    return source.replace(old, new, 1)

def adapt_delta(source):
    # Historical checked_host_api/stage/map/C6 identities remain untouched.
    source = replace_once(source, "directory = SPEC['root'] + '/operator/tutubom-recovery-v10'",
        "directory = _r11_historical_directory", 'historical map directory')
    source = replace_once(source, "SPEC['root'] + '/operator/rehost-v10/cohort-manifest.private.json'",
        "SPEC['root'] + '/operator/recovery-r11/cohort-manifest.private.json'", 'cohort manifest location')
    source = replace_once(source, "str(expected_identity['hostJob']), 'actual Actions job marker differs'",
        "str(_r11_execution_host['jobID']), 'actual Actions job marker differs'", 'current job marker')
    source = replace_once(source, "os.environ[variable] == str(expected_identity[key]), 'Actions environment differs'",
        "os.environ[variable] == str(_r11_execution_host[{'hostRun': 'runID', 'hostAttempt': 'attempt'}[key]]), 'Actions environment differs'",
        'current Actions environment')
    old = "            need(str(payload.get(key)) == str(stage['bindings'][bound]), 'actual v9 payload differs')"
    new = """            if key in ('runID', 'jobID', 'attempt'):
                need(str(stage['bindings'][bound]) == str(_r11_source_host[key]), 'historical delta host was relabeled')
                need(str(payload.get(key)) == str(_r11_execution_host[key]), 'actual r11 payload differs')
            else:
                need(str(payload.get(key)) == str(stage['bindings'][bound]), 'native runtime/session/project binding differs')"""
    return replace_once(source, old, new, 'historical versus current payload')
