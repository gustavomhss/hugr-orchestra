"""Exact qualified function bodies in isolated R15 namespaces; no old module mutation."""
import ast
import base64
import copy
import datetime
import hashlib
import json
import os
from pathlib import Path
import re
import sqlite3
import stat
import subprocess
import time
import types
import urllib.request

import bridge_archived_plan_r15 as archived
import bridge_common_r15 as b

def definition(raw, name):
    text = raw.decode()
    parsed = ast.parse(text)
    found = [node for node in parsed.body if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef))
             and node.name == name]
    b.need(len(found) == 1 and not found[0].decorator_list, 'One undecorated qualified function required: ' + name)
    node = found[0]
    return '\n'.join(text.splitlines()[node.lineno - 1:node.end_lineno]) + '\n'

def replace_once(source, old, new, label):
    b.need(source.count(old) == 1, 'Qualified composition anchor differs: ' + label)
    return source.replace(old, new, 1)

def compile_function(raw, name, namespace, edits=()):
    source = definition(raw, name)
    for old, new, label in edits:
        source = replace_once(source, old, new, label)
    exec(compile(source, '<r15-qualified-composition:' + name + '>', 'exec'), namespace)
    return namespace[name], b.sha(source.encode())

def contract(env):
    old = env['historicalContract']
    space = dict(vars(old))
    space.update(BASELINE=b.CATALOG_BASELINE, CARD=b.CARD, METHOD=b.METHOD, NAMESPACE=b.NAMESPACE,
                 native_terminal=b.native_terminal,
                 HISTORICAL_PLAN=b.SOURCE_PLAN_ID, HISTORICAL_CONTEXT=b.SOURCE_CONTEXT_ID,
                 HISTORICAL_VALID=b.VALIDATION_RECORD_ID, C6_WRAPPER_SHA256=env['wrapperSHA256'])
    mac = bool(os.environ.get('ORCHESTRA_SOL_MAC_BINDING'))
    if mac:
        b.need('macHost' in env and b.ROOT.startswith('/Users/') and b.CASE.startswith('/Users/'),
               'Authenticated private Mac binding required')
        space.update(ROOT=b.ROOT, CASE=b.CASE)
    current = types.SimpleNamespace(**space)
    hashes = {}
    if mac:
        function, hashes['check_c2_delivery'] = compile_function(env['nativeFiles']['round_contract_r14.py'], 'check_c2_delivery', space)
        current.check_c2_delivery = function
        space['check_c2_delivery'] = function
    for name, key in (('bind_validation', 'round_contract_r14.py'),
                      ('bind_review', 'round_contract_r14.py'),
                      ('observation_events', 'round_contract_r14.py')):
        edits = ()
        if name == 'observation_events':
            edits = (("events[-1]['type'] == 'session.next.step.ended.2'\n             and events[-1]['data'].get('finish') == 'stop'",
                      "native_terminal(events)", 'allow the exact trailing native automatic compaction pair'),)
        function, hashes[name] = compile_function(env['nativeFiles'][key], name, space, edits)
        setattr(current, name, function)
    def bind_plan(prepared, observed):
        return archived.c6_bindings(prepared, observed, env['campaign'])

    current.bind_plan = bind_plan
    hashes['bind_plan'] = b.sha(env['ownFiles']['bridge_archived_plan_r15.py'])
    # Functions compiled earlier resolve this single isolated namespace at call time.
    for name in ('bind_plan', 'bind_validation', 'bind_review', 'observation_events'):
        space[name] = getattr(current, name)
    current.compositionSHA256 = hashes
    if 'macCampaign' in env:
        raw = env['ownFiles'].get('mac_campaign_r15.py')
        b.need(isinstance(raw, bytes) and raw, 'Qualified Mac campaign module bytes required')
        hashes['mac_campaign_r15.py'] = b.sha(raw)
        current.macCampaignSourceSHA256 = hashes['mac_campaign_r15.py']
    return current

def documents(env, current_contract):
    raw = env['nativeFiles']['historical-r4/round_prepare_r14.py']
    space = {'c': current_contract, 'copy': copy, 'json': json}
    check_c6, c6_sha = compile_function(raw, 'check_c6', space, (
        ("report.get('parentHead') == observed['parentHead']",
         "report.get('parentHead') == plan['expectedSequence']", 'live C6 head is separate from archived plan head'),
    ))
    card_text, card_sha = compile_function(raw, 'card_text', space, (
        ('## Current R14 authority and C2 control', '## Current R15 authority and C2 control', 'current card title'),))
    return types.SimpleNamespace(check_c6=check_c6, card_text=card_text,
        compositionSHA256={'check_c6': c6_sha, 'card_text': card_sha})

def engine(env, current_contract, prepare, guard):
    raw = env['nativeFiles']['historical-r4/round_runtime_r14.py']
    space = {'c': current_contract, 'prep': prepare, 'g': guard, 'base64': base64,
             'datetime': datetime, 'json': json, 'os': os, 'Path': Path, 'stat': stat,
             'subprocess': subprocess, 'urllib': urllib, 'b': b}
    values, hashes = {}, {}
    for name in ('directory', 'exclusive', 'post', 'c2_delivery'):
        values[name], hashes[name] = compile_function(raw, name, space)
    def phase_active(actual_env):
        if not os.environ.get('ORCHESTRA_SOL_MAC_BINDING'):
            return actual_env['modules']['continuation_r11'].get_data('/api/session/active')
        binding = actual_env['macHost'].read_binding(os.environ['ORCHESTRA_SOL_MAC_BINDING'],
                                                       os.environ.get('ORCHESTRA_SOL_MAC_BINDING_SHA256'))
        b.need(binding['executionHost']['profileRoot'] == b.ROOT
               and binding['executionHost']['caseWorktree'] == b.CASE, 'Current Mac binding differs')
        return actual_env['macHost'].observe(binding)['active']
    space['_phase_active'] = phase_active
    values['phase_observe'], hashes['phase_observe'] = compile_function(raw, 'phase_observe', space, (
        ("env['modules']['continuation_r11'].get_data('/api/session/active')",
         "_phase_active(env)", 'read active sessions through current bound host'),
        ("path = g.ROUND / prepared['phase']", "path = g.ROUND / prep.phase_dir(prepared)",
         'resolve exact original or additive attempt namespace'),
        ("pending = db.execute('SELECT count(*) FROM session_input WHERE promoted_seq IS NULL').fetchone()[0]",
         "pending = db.execute('SELECT count(*) FROM session_input WHERE promoted_seq IS NULL').fetchone()[0]\n        event_prefix = g.prefix(db, current)", 'retain actual new event seals'),
        ("'parentHead': current, 'events': events, 'active': active, 'pendingInputs': pending,",
         "'parentHead': current, 'events': events, 'active': active, 'pendingInputs': pending, 'eventPrefix': event_prefix,",
         'bind observed event prefix'),
        ("events[-1]['type'] == 'session.next.step.ended.2' and events[-1]['data'].get('finish') == 'stop'",
         "b.native_terminal(events)", 'recognize a completed native automatic compaction after stop'),))
    original_delivery = values['c2_delivery']
    def delivery(plan, modules, *, create):
        if not os.environ.get('ORCHESTRA_SOL_MAC_BINDING'):
            return original_delivery(prepare.documentary_plan(plan, env), modules, create=create)
        binding = env['macHost'].read_binding(os.environ['ORCHESTRA_SOL_MAC_BINDING'],
                                              os.environ.get('ORCHESTRA_SOL_MAC_BINDING_SHA256'))
        host = binding['executionHost']
        b.need(host['profileRoot'] == b.ROOT and host['caseWorktree'] == b.CASE
               and b.ROOT.startswith('/Users/') and b.CASE.startswith('/Users/'), 'Current Mac binding differs')
        source = env['handoffFiles']['qualified/c6_evidence_v5.py']
        original = modules['c6_evidence_v5']
        local = dict(vars(original), ROOT=Path(b.ROOT), CASE=Path(b.CASE))
        def get_api(path):
            password = env['macHost'].private(binding['serverPasswordFile']).strip()
            authorization = base64.b64encode(b'orchestra:' + password).decode()
            request = urllib.request.Request(binding['endpoint'] + path, headers={'Authorization': 'Basic ' + authorization})
            with urllib.request.urlopen(request, timeout=20) as response:
                return json.load(response)
        local['get_api'] = get_api
        registered, hashes['mac_registered_permissions'] = compile_function(source, 'registered_permissions', local)
        clone = types.SimpleNamespace(**vars(original))
        clone.registered_permissions = registered
        adapted = dict(modules, c6_evidence_v5=clone)
        result = original_delivery(prepare.documentary_plan(plan, env), adapted, create=create)
        current_contract.check_c2_delivery(result, prepare.documentary_plan(plan, env))
        return result
    space['c2_delivery'] = delivery
    values['c2_delivery'] = delivery
    # Current R15 C6 uses the original four drivers and the exact existing stage/readable validators.
    # The two environment checks precede any output and then the exclusive attempt respectively.
    c6_edits = (
        ("set(packet) == {'schema', 'mode', 'preparation', 'observation'}",
         "set(packet) == {'schema', 'mode', 'campaign', 'preparation', 'observation', 'launchEnvironment'}",
         'explicit current C6 packet'),
        ("c.need(env['io'].regular(g.ROUND / 'plan/prepared.json') == prepared_raw, 'Original plan preparation differs')",
         "g.c6_environment(packet, prepared, before, env)",
         'validate actual launch environment before outputs'),
        ("wrapper = env['sourceDirectory'] / 'run_c6_r14.sh'",
         "g.stage_restored_plan(prepared_raw, observed_raw, prepared, env)\n    wrapper = env['sourceDirectory'] / 'run_c6_r15.sh'",
         'materialize read-only plan and current C2 evidence before the one C6 attempt'),
        ("c.need(env['io'].regular(wrapper) == env['ownFiles']['run_c6_r14.sh'],", "c.need(env['io'].regular(wrapper) == env['ownFiles']['run_c6_r15.sh'],", 'current wrapper raw'),
        ("env['ownFiles']['historical-c6-manifest-v11.json']",
         "env['nativeFiles']['historical-c6-manifest-v11.json']", 'retained C6 manifest'),
        ("c.sha(env['ownFiles']['run_c6_r14.sh'])",
         "c.sha(env['ownFiles']['run_c6_r15.sh'])", 'current wrapper provenance'),
        ("exclusive(path / 'attempt.json', c.encoded(attempt))",
         "before = g.guard(prepared, context, env, expected=observed['parentHead'], idle=True, plan_observation=observed)\n"
         "    launch_environment = g.c6_environment(packet, prepared, before, env)\n"
         "    attempt['launchEnvironmentSHA256'] = c.sha(c.encoded(launch_environment))\n"
         "    exclusive(path / 'attempt.json', c.encoded(attempt))",
         'fresh guard and launch check immediately before one C6 attempt'),
        ("timeout=900)",
         "timeout=900, env=dict(os.environ, **launch_environment['environment']))",
         'actual proven launch environment'),
        ("'nativeInputSubmitted': False, 'canonicalIndexWritten': False}",
         "'nativeInputSubmitted': False, 'canonicalIndexWritten': False,\n"
         "        'campaign': prepared['campaign'], 'checkpointSourceHost': b.SOURCE_HOST,\n"
         "        'historicalNativeProofHost': b.SOURCE_HOST, 'planCurrentOrigin': b.PLAN_SOURCE_HOST,\n"
         "        **b.checkpoint_lineage(prepared),\n"
         "        'launchEnvironment': c.asset(c.encoded(launch_environment)),\n"
         "        'launchEnvironmentHelperSHA256': b.C6_ENVIRONMENT_HELPER_SHA256}",
         'explicit current C6 host/environment and historical origins'),
    )
    # Three literal wrapper references are intentionally replaced by location, not a global source rewrite.
    c6_source = definition(raw, 'run_c6')
    for old, new, label in c6_edits:
        c6_source = replace_once(c6_source, old, new, label)
    historical_live_head = "observed['parentHead']"
    b.need(c6_source.count(historical_live_head) == 6, 'Exact C6 live head references differ')
    c6_source = c6_source.replace(historical_live_head, "prepared['expectedSequence']")
    exec(compile(c6_source, '<r15-qualified-composition:run_c6>', 'exec'), space)
    values['run_c6'] = space['run_c6']; hashes['run_c6'] = b.sha(c6_source.encode())
    values['compositionSHA256'] = hashes
    values['namespace'] = space
    return types.SimpleNamespace(**values)
