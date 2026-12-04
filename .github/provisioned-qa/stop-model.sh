#!/usr/bin/env bash
# Host dependency for real inference on a dedicated GitHub-hosted Stop runner.
set -euo pipefail
[[ "${CI:-}" == true && "${GITHUB_ACTIONS:-}" == true && "$(uname -s)" == Linux ]] ||
  { echo "Only the ephemeral GitHub Actions Linux runner may start the model" >&2; exit 1; }

case "${QA_OLLAMA_VARIANT:-qwen3}" in
  qwen3) model=qwen3:4b-instruct-2507-q4_K_M ;;
  qwen2.5) model=qwen2.5:1.5b ;;
  *) echo 'Unsupported hosted model variant' >&2; exit 1 ;;
esac
project=${QA_STOP_PROJECT:?set QA_STOP_PROJECT to a dedicated disposable project in /tmp}
[[ "$project" == /tmp/* && "$project" != /tmp/ && ! -e "$project" ]] ||
  { echo "Expected an unused fixture directory under /tmp" >&2; exit 1; }
mkdir -m 0755 "$project"
cat > "$project/README.txt" <<'READ_ME'
Disposable project for qualifying Activity Monitor Stop with an actual local model.
The only declared provider is a loopback OpenAI-compatible Ollama server.
The test asks the native process_control tool to start /usr/bin/sleep and /usr/bin/tail.
The project denies unrelated tools and asks before command execution.
READ_ME
cat > "$project/orchestra.json" <<CONFIG
{
  "model": "qa-ollama/$model",
  "agents": {
    "maestro": {
      "model": "qa-ollama/$model",
      "system": "You operate a disposable Activity Monitor project with exact executable isolation. Copy the requested process_control JSON arguments verbatim. argv[0] MUST be the provided absolute path starting with /usr/bin/, including every slash. A basename like sleep or tail cannot start an isolated process. Do not add any properties. Report the actual tool result and leave the process running.",
      "permissions": [
        { "action": "*", "resource": "*", "effect": "deny" },
        { "action": "process_control", "resource": "*", "effect": "ask" },
        { "action": "bash", "resource": "*", "effect": "ask" },
        { "action": "effect", "resource": "capability:job:process.start", "effect": "allow" },
        { "action": "read", "resource": "capability:job:process.start", "effect": "allow" }
      ]
    }
  },
  "providers": {
    "qa-ollama": {
      "name": "Omni QA Ollama",
      "api": {
        "type": "aisdk",
        "package": "@ai-sdk/openai-compatible",
        "url": "http://127.0.0.1:11434/v1",
        "settings": {
          "generation": { "temperature": 0, "maxTokens": 512 }
        }
      },
      "models": {
        "$model": {
          "name": "Omni QA Qwen",
          "capabilities": { "tools": true, "input": ["text"], "output": ["text"] },
          "limit": { "context": 16384, "input": 15872, "output": 512 }
        }
      }
    }
  }
}
CONFIG
container=orchestra-qa-ollama
# This server listens only on loopback. No model credentials are provisioned.
timeout 180s docker pull ollama/ollama:0.13.5
docker run --detach --rm --name "$container" \
  --publish 127.0.0.1:11434:11434 \
  --security-opt=no-new-privileges --pids-limit 512 \
  --env OLLAMA_CONTEXT_LENGTH=16384 --env OLLAMA_NUM_PARALLEL=1 --env OLLAMA_FLASH_ATTENTION=1 \
  ollama/ollama:0.13.5
for attempt in {1..40}; do
  if docker exec "$container" ollama list >/dev/null 2>&1; then
    timeout 240s docker exec "$container" ollama pull "$model"
    exit
  fi
  sleep 0.5
done
echo "Ollama did not start on the hosted loopback" >&2
exit 1
