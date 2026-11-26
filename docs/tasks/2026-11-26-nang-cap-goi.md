# Giao việc: Nâng cấp các gói có lỗ hổng (zod 4, vitest 5, csv-parse 7)

**Thứ tự:** làm **sau khi** 3 nhánh song song (A, B, C trong `docs/tasks/2026-11-26-song-song-00-dieu-phoi.md`) đã gộp vào `main`. zod 4 đụng khoảng 20 file nên làm sớm hơn sẽ xung đột với cả 3 nhánh.

Đọc trước: `CLAUDE.md`.

Quy tắc chung:
- Làm trên nhánh riêng `chore/nang-cap-goi`.
- Mỗi gói 1 commit, `git add` từng file, không push.
- Không sửa hay commit `docs/`.
- Không đổi hành vi nghiệp vụ. Mọi thay đổi chỉ để chạy được trên phiên bản mới.

---

## Lý do (kết quả `npm audit` ngày 26/11/2026)

| Gói | Mức | Mã cảnh báo | Bản đang cài | Bản sửa |
|---|---|---|---|---|
| `zod` (gói chạy thật) | cao | GHSA-mrhx-c7xc-m3w5: tốn bộ nhớ khi kiểm mảng/tập quá lớn | 3.25.76 | ≥ 4.6.6 |
| `tinypool` (qua vitest) | nghiêm trọng | GHSA-5gmw-xhrv-c9v3, GHSA-85c8-ppgw-ccpr | 1.1.1 | vitest 5.1.2 |
| `vitest`, `@vitest/mocker` | trung bình | GHSA-82fw-gwwq-j7x9, GHSA-qxg6-89mg-rqv8 | 3.2.7 | 5.1.2 |
| `csv-parse` (gói chạy thật) | trung bình | GHSA-8cw4-87c7-c6xx: thay prototype qua `columns` | 5.6.0 | ≥ 7.0.2 |

Sau khi xong, `npm audit` phải về 0 mục mức cao và nghiêm trọng. Nếu còn, ghi rõ gói nào và vì sao chưa sửa được.

---

## 1. csv-parse 5 → 7

- Chỉ dùng ở `src/bridges/meta-ads-connector.ts` (`parse` từ `csv-parse/sync`, với `columns: true`, `skip_empty_lines`, `trim`).
- Theo CHANGELOG chính thức:
  - **6.0.0** đổi tên một số tùy chọn (ví dụ `relax` → `relax_quotes`). Repo không dùng các tùy chọn này.
  - **7.0.0** ghi "không có thay đổi phá vỡ", nhưng có dòng *"align trim with ECMAScript whitespace"*.
- Tự kiểm trong README của bản 7 rằng `csv-parse/sync` và 3 tùy chọn trên vẫn còn.
- Test mới:
  - file CSV xuất từ Meta có BOM;
  - ô có khoảng trắng không ngắt (U+00A0) ở đầu/cuối;
  - số kiểu Việt Nam `1.234.567`.

  Kết quả phải giống bản cũ.
- Test chặn lỗ hổng: CSV có cột tên `__proto__` hoặc `constructor` không được làm đổi prototype của bản ghi.

## 2. vitest 3 → 5

- Vitest 5 cần **Node ≥ 22.12.0** và Vite ≥ 6.4.0 (đang có Vite 7.3.8).
  - Đổi `engines.node` trong `package.json` thành `>=22.12.0`.
  - Cập nhật bước kiểm Node trong `vp doctor` cho khớp.
- Đọc hướng dẫn chuyển đổi chính thức. Trang https://vitest.dev/guide/migration.html chỉ có phần 4 → 5; phần 3 → 4 ở https://v4.vitest.dev/guide/migration. Các thay đổi 4 → 5 dễ làm hỏng test:
  - `clearMocks` mặc định thành `true`;
  - lệnh kiểm bất đồng bộ không `await` sẽ làm test thất bại;
  - `vi.mock` / `vi.hoisted` đặt trong hàm sẽ báo lỗi;
  - không còn tìm file cấu hình ở thư mục cha.
- **Không** được sửa test bằng cách bỏ bớt lệnh kiểm, thêm `.skip`, hay hạ ngưỡng. Test nào phải sửa thì ghi lý do trong commit.

## 3. zod 3 → 4 (việc lớn nhất)

Đọc https://zod.dev/v4/changelog trước khi sửa. Các điểm đụng tới repo:

### a. `zod-to-json-schema` — rủi ro cao nhất
- Đang dùng ở 2 nơi:
  - `src/llm/claude-cli-provider.ts`: sinh `--json-schema` cho mỗi lượt gọi Claude;
  - `scripts/build-skill-schemas.ts`.
- Gói này viết cho zod 3. Phải kiểm xem nó có chạy đúng với schema zod 4 không. Nếu sinh ra schema rỗng thì Claude trả JSON tùy ý mà không báo lỗi.
- Hướng sửa: chuyển sang hàm sinh JSON Schema có sẵn của zod 4 (tra docs zod 4, mục JSON Schema). Bỏ `zod-to-json-schema` khỏi `package.json` nếu không còn dùng.
- Test bắt buộc: schema đầu ra của reviewer và của ma trận content khi đổi sang JSON Schema phải:
  - có `properties` và `required` đúng tên trường;
  - không phải `{}`;
  - không còn `$ref` (đang dùng `$refStrategy: "none"`).
- Chạy `npm run build:schemas`. Nếu các file `skills/*/*.schema.json` thay đổi, chỉ giữ lại khi nghĩa không đổi (thứ tự khóa, mô tả). Trong báo cáo, liệt kê file nào đổi và đổi gì. **Không** đụng `SKILL.md`.

### b. Chỗ cụ thể trong `src/`
- `.default()` (theo changelog: gặp `undefined` thì trả thẳng giá trị mặc định, không chạy qua schema; giá trị mặc định phải đúng kiểu đầu ra):
  - `src/mcp/claude-brain-tools.ts:98` và `:192`: `z.object({}).strict().optional().default({})`;
  - `src/schemas/voc-and-priors.schema.ts:32`: `.nullable().default(null)`.

  Test lại các tool MCP tương ứng khi gọi không có tham số.
- `.strict()` / `.passthrough()`: đã cũ nhưng vẫn dùng được. Có thể đổi sang `z.strictObject()`. Không bắt buộc.
- `.superRefine()`:
  - nằm ở `src/autopilot/brand-autonomy.ts:42` và `src/brain/memory/fact-schema.ts:46`;
  - vẫn chạy được nhưng `ctx.path` đã bị bỏ (repo hiện không dùng);
  - các test chống tự học sai và quyền tự động phải đạt nguyên vẹn.
- `z.string().url()` (6 chỗ: `competitors-registry.ts`, `news-briefs.ts`, `claude-brain-tools.ts`, `brand-context.schema.ts`, `voc-and-priors.schema.ts`):
  - đã cũ, nên đổi sang `z.url()`;
  - changelog **không nói** zod 4 có chấp nhận `javascript:`, `file:`, `data:` hay không;
  - thêm test: mọi URL mà agent nộp để đọc trang (đối thủ, tin tức) phải bị từ chối nếu không phải `http`/`https`. Chặn này phải nằm trong code repo (bộ đọc an toàn / bộ chặn SSRF), không phụ thuộc zod.
- Số (theo changelog):
  - `Infinity` không còn hợp lệ;
  - `.int()` chỉ nhận số nguyên an toàn.

  Kiểm các trường tiền VND và trần ngân sách vẫn nhận giá trị thật (ví dụ 50.000.000).
- `message` trong tham số vẫn dùng được (đã cũ). `invalid_type_error` / `required_error` đã bị bỏ: tìm và sửa nếu có.
- `ZodError.errors` đã bị bỏ, phải dùng `.issues`; `.flatten()` / `.format()` đã cũ. Tìm toàn repo, kể cả `tests/`.

### c. MCP SDK
- `@modelcontextprotocol/sdk` 1.32.2 khai báo `zod: "^3.25 || ^4.0"`, nên dùng được zod 4.
- `src/mcp/server.ts` khai `inputSchema` bằng JSON Schema viết tay, không đưa zod vào SDK. Chỉ cần chạy lại test MCP.
- Trong `package.json`, đổi `@modelcontextprotocol/sdk` thành `^1.32.2` cho khớp bản đang cài.

---

## Kiểm cuối

- `npx tsc --noEmit` sạch.
- `npm test` đạt 5 lần liên tiếp, số test không giảm so với trước khi nâng cấp.
- `npm audit`: chép kết quả vào báo cáo.
- `npm run vp -- doctor --skip-claude` chạy như cũ.
- Một lượt `npm run vp -- claude-selftest` trên máy đã `/login`, để chứng minh `--json-schema` sinh từ zod 4 vẫn ép Claude trả đúng cấu trúc. Máy chưa đăng nhập thì ghi "chưa kiểm".

## Bổ sung sau khi gộp A, B, C vào `main` (PR #6, commit `64074d5`)

Phần trên viết trước khi gộp, nên số dòng có thể đã lệch: tìm theo nội dung, đừng tìm theo số dòng. Phần dưới là những chỗ mới có trên `main`.

**`npm audit` trên `main` lúc 26/11 tối:**

| Gói | Mức | Bản sửa npm đề xuất |
|---|---|---|
| `zod` | cao | 4.6.7 |
| `vitest`, `tinypool` | nghiêm trọng | vitest 5.1.2 |
| `@vitest/mocker` | trung bình | vitest 5.1.2 |
| `csv-parse` | trung bình | 7.0.3 |

`jose` 6.2.18 (C thêm vào) không bị báo.

**`zod-to-json-schema` có thêm 1 chỗ dùng:**
- `src/llm/codex-cli-provider.ts`: sinh file `--output-schema` cho Codex khi làm giám khảo `reviewer`. Đây là chỗ mới, ngoài 2 chỗ đã nêu ở mục 3a.
- Cả 3 chỗ phải chuyển sang hàm sinh JSON Schema của zod 4.
- Test bắt buộc cho schema của Codex giống như với Claude: có `properties` và `required` đúng tên trường, không phải `{}`, không còn `$ref`.
- Giữ đúng các bước code hiện tại đang làm sau khi sinh schema: bỏ khóa `$schema`, rồi chạy `enforceMaxStringLengthsInJsonSchema`. Kiểm `maxLength` vẫn có trên các trường chuỗi. Đọc kỹ hàm hiện tại trước khi đổi.

**`z.ZodIssueCode.custom`:**
- Đang dùng trong `src/agents/agent-runtime-config.ts` (10 chỗ), `src/autopilot/brand-autonomy.ts` (6 chỗ), `src/brain/memory/fact-schema.ts` (2 chỗ).
- Tra changelog zod 4 xem `ZodIssueCode` còn được xuất hay không. Nếu tsc báo lỗi hoặc ghi là đã cũ, đổi sang `code: "custom"`.
- Kiểm thông báo lỗi tiếng Việt vẫn hiện đúng trong giao diện chọn model (`routes-models.ts`) và gắn skill (`routes-skills.ts`). Hai route này đọc `err.issues` từ `ZodError`.

**Schema mới có `.default()` hoặc `z.record()` cần kiểm theo luật mới của zod 4:**
- `src/viewer-server/viewer-config.ts`:
  - nhiều `.default()`;
  - trường `port` có dạng `.refine(...).default(4186)`, và test 16 của viewer (chặn cổng văn phòng) phải đạt nguyên vẹn.
- `src/llm/usage-ledger.ts`: `z.record(z.string(), ...).default({})`.
- `src/agents/agent-runtime-config.ts`:
  - `skillPins: z.record(...)`;
  - các schema dùng `.strict()`;
  - file cấu hình cũ (không có `skillPins` / `skillHistory`) vẫn phải đọc được.

**Node:**
- `engines.node` hiện là `>=22.0.0`; đổi thành `>=22.12.0` như mục 2.
- Máy đang chạy Node v26.

**Không đụng tới các PR của Dependabot** đang mở trên GitHub (csv-parse, zod và 2 PR gộp nhiều gói). Không merge, không đóng. Claude sẽ xử lý sau khi nhánh này gộp vào `main`.

**Mốc test trên `main`:** 162 đạt, 1 bỏ qua.

## Báo cáo

- Danh sách commit.
- Từng gói: bản cũ → bản mới, file đã sửa, lý do.
- Danh sách file `*.schema.json` thay đổi (nếu có).
- Kết quả `npm audit` trước và sau.
- Mục nào chưa kiểm được, ghi rõ "chưa kiểm".
