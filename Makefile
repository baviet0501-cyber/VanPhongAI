.PHONY: install build test verify-team doctor serve-core serve-office

install:
	bash deploy/vps/install-vps.sh

build:
	npm --prefix pixel-office run build

test:
	./.venv/bin/pytest -v
	npm --prefix pixel-office test

verify-team:
	./bin/ai-office verify-team

doctor:
	./bin/ai-office doctor

serve-core:
	./bin/ai-office serve --host 127.0.0.1 --port 8080

serve-office:
	AI_OFFICE_PYTHON_URL=http://127.0.0.1:8080 AI_OFFICE_CLAUDE_20X_ONLY=1 AI_OFFICE_TMUX_SOCKET=ai-office node pixel-office/dist/cli.js --host 127.0.0.1 --port 3100
