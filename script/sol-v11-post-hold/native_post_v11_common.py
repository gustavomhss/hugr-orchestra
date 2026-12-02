"""V11 post-dispatch transport; preserves the already qualified current common."""
from native_v11_common import *
import native_v11_common as native
from v11_post_support import post_payload, REMOTE_POST_GUARD


def parser(description):
    result = native.parser(description)
    result.add_argument('--dispatch-observation', required=True)
    result.add_argument('--dispatch-observation-sha256', required=True)
    result.add_argument('--expected-head', type=int)
    return result


def remote(args, code, extra=None, label='readback', timeout=100):
    require(isinstance(extra, dict) and isinstance(extra.get('state'), dict), 'Current post-dispatch state required')
    value = dict(extra)
    idle_required = label not in ('code-review-observation', 'task-continuation-observation')
    guard = post_payload(args, value['state'], idle_required=idle_required)
    if 'expectedSequence' in value and 'expectedSequence' in guard:
        require(value['expectedSequence'] == guard['expectedSequence'], 'Conflicting --expected-seq and --expected-head')
    value.update(guard)
    # None of these phases may invoke the pre-arm guard from the frozen common.
    require(value.get('phase') not in ('plan', 'validation', 'review', 'presentation'), 'Wrong post-dispatch phase')
    return native.remote(args, REMOTE_POST_GUARD + '\n' + code, value, label=label, timeout=timeout)
