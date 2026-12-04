.PHONY: install build test verify-team doctor serve-core serve-office tunnel-url tunnel-status tunnel-quick tunnel-notify tunnel-setup

install:
	bash deploy/vps/install-vps.sh

build:
	cd pixel-office && node esbuild.js --production && npm run build:webview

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
	AI_OFFICE_PYTHON_URL=http://127.0.0.1:8080 AI_OFFICE_STRICT_AUTH=$${AI_OFFICE_STRICT_AUTH:-1} AI_OFFICE_CLAUDE_20X_ONLY=1 AI_OFFICE_TMUX_SOCKET=ai-office AI_OFFICE_ALLOWED_HOSTS=$${AI_OFFICE_ALLOWED_HOSTS:-.trycloudflare.com} node pixel-office/dist/cli.js --host 127.0.0.1 --port 3100

tunnel-url:
	./bin/ai-office tunnel-url

tunnel-status:
	./bin/ai-office tunnel status

tunnel-quick:
	./bin/ai-office tunnel run --mode quick --print-token

tunnel-notify:
	./bin/ai-office tunnel notify

tunnel-setup:
	sudo bash deploy/vps/zero-trust/setup-cloudflare-tunnel.sh
