# Agent instructions for ChessBot

Project rules for AI coding agents (Claude Code, Codex, OpenCode, Gemini) working in this repository. They add to the agents' global instructions; where the two conflict, ask the owner rather than picking one.

## Model routing

This is the owner's routing for work on ChessBot. It sets which model to use for which kind of work. It does not set prices or rank the models.

| Route | Owner's wording | Model ID to use | Verified |
| :- | :- | :- | :- |
| Primary | Claude Team: Sonnet and Opus, quota weight 2x | Claude Code `--model sonnet` / `--model opus` (currently `claude-sonnet-5-5` / `claude-opus-5-5`) | Yes: `claude --help` aliases and the current Claude model list |
| Bulk work | OpenCode Go: DeepSeek V4.1 Flash | `opencode-go/deepseek-v4.1-flash`, paid, approved by the owner for bulk work; select it explicitly with `--model` (`opencode run --model opencode-go/deepseek-v4.1-flash`). The default stays `opencode/deepseek-v4.1-flash-free`. | Yes: `opencode models` lists it under the `opencode-go` provider |
| GPT | GPT Pro: 6.3 Astra and 6.2 Sol | `gpt-6.3-astra`, `gpt-6.2-sol` (`codex -m <id>`) | Yes: `codex debug models` |
| Gemini | Gemini Student: Hydrogen only | `gemini-4-hydrogen` (unverified) | No: the ID comes from third-party guides, not from a Google page or a Gemini CLI, and the Gemini CLI is not installed. Google AI Developers Forum reports say Hydrogen shows as unavailable on student trial accounts in Antigravity, so confirm access before routing work to it. |

- **Primary.** Claude Team Sonnet and Opus are the primary models, with a quota weight of 2x. That figure is the owner's; this file does not define it further.
- **Bulk work.** Bulk work goes to DeepSeek V4.1 Flash through OpenCode Go. `opencode-go/deepseek-v4.1-flash` is paid; the owner approved it for bulk work on 2026-12-12. Select it explicitly with `--model` on each run. OpenCode's configured default stays the free `opencode/deepseek-v4.1-flash-free`; do not change the default to a paid model. The paid first-party DeepSeek provider and other paid models still need the owner's approval.
- **GPT.** Use GPT 6.3 Astra or 6.2 Sol through Codex, chosen with `codex -m gpt-6.3-astra` or `codex -m gpt-6.2-sol`. Do not change Codex's configured default model from this file.
- **Gemini.** Use only the model the owner calls "Hydrogen" on the Gemini Student plan, recorded above as the unverified `gemini-4-hydrogen`. Confirm the ID and that the account can use Hydrogen before routing work to it.
- Check a model ID against the installed CLI (`claude --help`, `opencode models`, `codex debug models`) before putting it in a script or config. Do not invent IDs.
- Do not add prices or rankings here.

## Non-UI Claude sessions

Backend, engine and test workers can start Claude Code with `claude --settings .claude/settings.non-ui.template.json`. For that one session the file:

- hides the design, marketing, Swift and Vercel skills through `skillOverrides` (the Orca skills, Graphify and the debugging and verification skills stay on);
- sets `IMPECCABLE_HOOK_DISABLED=1`, so the user-level Impeccable hooks, including its Stop design pass, exit without doing anything. Every other hook keeps running.

Claude Code does not load the file unless it is passed with `--settings`. UI work should start without it.
