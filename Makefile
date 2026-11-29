.PHONY: doctor test benchmark render serve repurpose-demo

PY := ./.venv/bin/python

doctor:
	./bin/ai-office doctor

test:
	PYTHONPATH=src $(PY) -m pytest -v

benchmark:
	./bin/ai-office benchmark

render:
	./bin/ai-office render-assets

serve:
	./bin/ai-office serve --host 127.0.0.1 --port 8080

repurpose-demo:
	./bin/ai-office repurpose --slug "2026-12-van-phong-ai-sme" --headline "Chuẩn hóa Văn phòng AI Đa Phòng Ban cho SME Việt Nam 2026"
