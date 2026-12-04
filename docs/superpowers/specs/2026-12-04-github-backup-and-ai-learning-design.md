# Nghiên Cứu Đa Nguồn & Thiết Kế Kiến Trúc Chốt: Sao Lưu Bộ Nhớ Doanh Nghiệp Lên GitHub Riêng & Trích Xuất Dữ Liệu Học AI (`ai-learning/`)

- **Ngày lập**: `2026-12-04`
- **Môi trường mục tiêu**: Windows VPS (`deploy/windows-vps/`) + Giao diện Web Portal v2 + Kho GitHub Private đứng tên riêng từng doanh nghiệp
- **Phạm vi giai đoạn 1**: Chiều đẩy sao lưu tự động & thủ công chống lỗi + Tách ngăn dữ liệu huấn luyện AI (`ai-learning/`) + Gói di chuyển nhanh sang VPS mới (`latest-backup`)

---

## 1. Tổng Hợp Nghiên Cứu Đa Nguồn (6 Phát Hiện Kỹ Thuật & Pháp Lý Quyết Định Thiết Kế)

Qua đối chiếu tài liệu chính thức của **GitHub REST API (Git Database & Releases)**, **SQLite Online Backup & `sqlite-vec`**, **HuggingFace TRL / Agentic Context Engineering (GEPA, MIPROv2 2025–2026)** và **Luật Bảo vệ dữ liệu cá nhân Việt Nam số 91/2025/QH15 (hiệu lực 01/01/2026)**, có **6 bẫy thực tế** buộc phải khóa cứng trong thiết kế:

### 1.1. Bẫy SQLite `vec0` khi chạy `VACUUM` (`OperationalError: no such module: vec0`)
- **Bằng chứng kỹ thuật**: `office_brain.db` sử dụng bảng ảo vector `memories_vec USING vec0(...)` của extension `sqlite-vec` (`src/ai_office/memory_store.py:301`). Trong SQLite, lệnh `VACUUM` dựng lại toàn bộ schema và gọi hàm `xConnect` của mọi bảng ảo. Nếu tiến trình sao lưu mở bản chụp `.db` bằng `sqlite3` chuẩn mà chưa nạp `sqlite_vec.load(conn)`, lệnh `VACUUM` lập tức nổ lỗi `OperationalError: no such module: vec0`. Ngược lại, **SQLite Online Backup API (`src_conn.backup(dst_conn)`)** chép ở tầng trang B-tree nguyên tử nên an toàn tuyệt đối với cả chế độ `WAL` lẫn bảng ảo `vec0` mà không khóa tiến trình Web/MCP đang ghi.
- **Quyết định chốt**:
  1. Dọn các dòng cũ của `choreography_events` (giữ tối đa 500 sự kiện gần nhất) và `channel_outbox` đã gửi (> 7 ngày) ngay trên kết nối sống định kỳ.
  2. Chụp nóng bằng `src_conn.backup(dst_conn)`. Chỉ gọi `VACUUM` trên bản chụp tạm nếu nạp được `sqlite_vec` (hoặc DB chưa tạo bảng `vec0`); nếu không, giữ nguyên bản chụp trang B-tree sạch đã gộp hết WAL và kiểm tra `PRAGMA quick_check` trên các bảng chuẩn.

### 1.2. Bẫy GitHub REST API `409 Conflict: Git Repository is empty` & Giới hạn Secondary Rate Limit
- **Bằng chứng kỹ thuật**:
  - Khi tạo kho GitHub mới mà quên tích *"Add a README file"*, mọi lệnh gọi thẳng vào Git Database API (`POST /git/blobs`, `POST /git/trees`) đều bị từ chối với mã **`409 Conflict (Git Repository is empty)`**. Cách duy nhất khởi tạo kho rỗng qua API là gọi **Contents API** (`PUT /repos/{owner}/{repo}/contents/README.md`) cho commit đầu tiên.
  - Nếu gọi tuần tự hàng chục lệnh `POST /git/blobs` cho 60–80 tệp, GitHub dễ chặn bằng **Secondary Rate Limit (`403` / `429`)**. Tuy nhiên, `POST /repos/{owner}/{repo}/git/trees` cho phép truyền trực tiếp trường `"content"` (UTF-8) cho các tệp văn bản nhỏ và truyền `"sha": null` để xóa tệp cũ trên nền `base_tree`. Đồng thời, mã băm Git blob `sha1("blob " + len + "\0" + bytes)` tính được ngay tại máy cục bộ.
- **Quyết định chốt**:
  1. Tự phát hiện kho rỗng (`404`/`409`) -> tự động khởi tạo `README.md` qua Contents API (khách tạo kho trống trơn cũng chạy mượt 100%).
  2. Tính `git_blob_sha1` cục bộ so với cây từ xa (`GET /git/trees/{sha}?recursive=1`): **chỉ đẩy những tệp thực sự đổi nội dung**. Đêm 03:00 nếu công ty không phát sinh thay đổi -> **0 commit rác, 0 tốn băng thông**.
  3. Gộp các tệp văn bản đổi nội dung (`< 512 KB`) vào mảng `tree` (tối đa 40 tệp hoặc `3 MB`/lô) -> mỗi lần đồng bộ chỉ mất **4–5 request HTTPS**, triệt tiêu hoàn toàn nguy cơ dính Rate Limit.

### 1.3. Bẫy GitHub Deploy Key không gọi được Releases API vs Fine-Grained PAT + Cảnh báo hết hạn Token
- **Bằng chứng kỹ thuật**: SSH Deploy Key chỉ chạy giao thức Git SSH, **không thể xác thực** vào `api.github.com` hay `uploads.github.com` (không tạo/ghi đè được gói `.zip` ở mục Releases và vướng cổng 22 trên nhiều Windows VPS). Trong khi đó, **Fine-Grained PAT (`github_pat_...`)** cấp quyền duy nhất **`Contents: Read and write`** trên **đúng 1 kho của khách** dùng được cho cả nhánh `main` lẫn mục `Releases`. Mọi phản hồi từ GitHub API đều trả kèm header **`GitHub-Authentication-Token-Expiration`** (hoặc bỏ trống nếu khách dùng Classic PAT `No expiration`).
- **Quyết định chốt**: Hỗ trợ cả Fine-Grained PAT (`github_pat_...`) lẫn Classic PAT (`ghp_...`) lưu ngoài workspace tại `%LOCALAPPDATA%\ai-office\secrets\<slug>.env`. Tự đọc header `GitHub-Authentication-Token-Expiration` để hiện số ngày còn lại trên Web và bật cảnh báo vàng trước **14 ngày** khi sắp hết hạn.

### 1.4. Bẫy GitHub Releases `422 already_exists` & Mất trắng bản cũ nếu rớt mạng giữa chừng
- **Bằng chứng kỹ thuật**: Endpoint `POST https://uploads.github.com/.../assets` không cho phép ghi đè trùng tên (trả về **`422 Unprocessable Entity: already_exists`**). Nếu xóa file `.zip` cũ trước rồi mới upload file mới mà mạng đứt giữa chừng, kho của khách sẽ mất sạch bản `.zip` dự phòng.
- **Quyết định chốt (Xoay vòng an toàn 2 pha)**: Upload file mới mang dấu thời gian `vps-migrate-<slug>-<YYYYMMDD-HHMMSS>.zip` lên thẻ Release cố định `latest-backup` **TRƯỚC**; chỉ sau khi GitHub trả về `201 Created` và khớp kích thước mới gọi `DELETE` dọn các asset `vps-migrate-*` cũ hơn trên cùng thẻ `latest-backup`. Luôn bảo toàn ít nhất 1 gói di chuyển VPS hợp lệ mọi thời điểm.

### 1.5. Bẫy GitHub Secret Scanning Push Protection (`409 Conflict`)
- **Bằng chứng kỹ thuật**: GitHub quét khóa bí mật ngay trên REST API tạo blob/tree và chặn commit với mã `409 Conflict` nếu lọt token thật. Kiểm tra `src/ai_office/security.py:31-45` hiện tại mới lọc `gh[pousr]_...` mà **chưa lọc mẫu Fine-Grained PAT `github_pat_[A-Za-z0-9_]{22,}`** cũng như JWT `eyJ...`.
- **Quyết định chốt**: Bổ sung mẫu `github_pat_...`, `glpat-...`, `eyJ...` (JWT Bearer) vào `SECRET_PATTERNS` trong `security.py` để làm sạch trước khi tạo blob.

### 1.6. Chiến lược Huấn luyện AI 2 Tầng (Context Evolution + TRL SFT/DPO) & Tuân thủ Luật BVDLCN 91/2025/QH15
- **Bằng chứng kỹ thuật & pháp lý**:
  1. **Tận dụng cho cả Claude lẫn Model riêng**:
     - Đội nhân sự chạy trên Claude (mô hình đóng trọng số) hưởng lợi **ngay lập tức, 0 tốn GPU** từ kỹ thuật **Agentic Context Engineering / GEPA / MIPROv2**: gom các quy tắc chủ sửa bài (`coaching_lessons`), đề xuất quy trình được duyệt/bác bỏ (`skill_evolutions`) và lỗi chấm chéo (`peer_reviews`) để nâng cấp bộ `SKILL.md` gốc theo từng mẫu ngành.
     - Đồng thời, xuất đúng cấu trúc **`prompt / chosen / rejected` (DPO)** và **`messages` (SFT)** chuẩn thư viện **HuggingFace TRL** để sẵn sàng fine-tune mô hình mã nguồn mở riêng (như bộ chấm Copy-QA, phân loại khách hoặc viết nháp nội bộ) khi cần.
  2. **Luật Bảo vệ dữ liệu cá nhân 91/2025/QH15 (hiệu lực 01/01/2026 tại Việt Nam, chế tài tới 5% doanh thu)**:
     - Cấm tự ý thu thập dữ liệu cá nhân của khách hàng để huấn luyện AI khi chưa có đồng thuận rõ ràng và chưa ẩn danh hóa.
- **Quyết định chốt**:
  - **Mặc định 100% dữ liệu chỉ đẩy lên kho GitHub Private đứng tên khách hàng** (bên triển khai không tự động kéo ngầm về máy chủ trung tâm).
  - Tách hẳn thư mục **`ai-learning/`** khỏi sổ sách tài chính **`company-ledger/`**, và áp dụng bộ **ẩn danh thông tin cá nhân tự động (`deidentify_pii`)** ngay trên mọi dòng `ai-learning/*.jsonl` (thay số điện thoại VN bằng `<SDT>`, email bằng `<EMAIL>`, số tài khoản/thẻ dài bằng `<SO_TK>`) để tập dữ liệu học AI sạch pháp lý ngay từ gốc.

---

## 2. Mục Tiêu, Phi Mục Tiêu & Tiêu Chí Thất Bại

- **Mục tiêu (Goals)**:
  1. Chủ doanh nghiệp / kỹ thuật viên triển khai chỉ cần dán **Link kho GitHub Private + Mã Token** ngay trên tab *Sao Lưu Dữ Liệu* của Web Portal, bấm *"Kiểm tra kết nối"* và *"Sao lưu lên GitHub ngay"*.
  2. Tự động đồng bộ ngầm lúc **03:00 sáng** trên Windows VPS và khi chủ **Xác nhận chuẩn** Sổ tay / duyệt nâng cấp quy trình AI.
  3. Kho GitHub tách sạch 2 tầng: **Nhánh `main`** chỉ chứa văn bản + ngăn `ai-learning/` chuẩn hóa (không phình dung lượng sau nhiều năm); **Mục `Releases` (`latest-backup`)** giữ 1 gói `vps-migrate-<slug>-<stamp>.zip` chứa nguyên `.memory/office_brain.db` để đổi VPS giải nén chạy lại trong 10 giây.
  4. Giữ tương thích ngược 100% với tính năng tải gói `.zip` cục bộ hiện có trên Web.
- **Phi mục tiêu giai đoạn này (Non-Goals)**:
  - Chưa làm giao diện trình thuật sĩ khôi phục nhiều bước (*Web Restore Wizard*) ngay trên Web Portal (nhưng **có sẵn lệnh cứu hộ 1 dòng `ai-office restore-github`** cho kỹ thuật viên khi dựng VPS mới hoặc cứu DB hỏng, cộng với giải nén trực tiếp gói `vps-migrate-*.zip`).
  - Không tự động đẩy dữ liệu của khách về kho trung tâm của nhà cung cấp.
- **Tiêu chí cấm vi phạm (Anti-Goals)**:
  - Không bao giờ đặt `.git` vào thư mục sống `D:\CongTyAI\<slug>\` hay bắt buộc máy phải cài sẵn `git.exe` / mở cổng SSH 22.
  - Không bao giờ đẩy bảng rác (`memories_vec`, `memories_fts`, `choreography_events`, `channel_outbox`) hoặc khóa bí mật thật lên nhánh `main`.
  - Không bao giờ xóa gói `.zip` cũ trên GitHub Releases trước khi gói `.zip` mới đã tải lên thành công.

---

## 3. Các Phương Án Đã Cân Nhắc & Lý Do Chốt

| Phương án | Cơ chế | Đánh đổi | Kết luận |
| :--- | :--- | :--- | :--- |
| **A. GitHub HTTPS API thuần Python + Tách nhánh `main` (`ai-learning/` + văn bản) & `Releases` (`latest-backup` `.zip`)** | Không dùng `git.exe`; so khớp `git_blob_sha1` đẩy tệp đổi lên `main`; xoay vòng an toàn gói `.zip` chứa `.db` trên `Releases`. | Dùng PAT (xử lý triệt để hạn Token bằng đọc header `GitHub-Authentication-Token-Expiration` & cảnh báo trước 14 ngày). | **CHỐT CHỌN** — ổn định nhất trên Windows VPS, 0 lỗi khóa file, vừa sạch dữ liệu train AI vừa đổi VPS trong 10 giây. |
| **B. Thư mục đệm `PortableGit` + SSH Deploy Key** | Chép file sang thư mục đệm rồi gọi `git.exe` qua cổng SSH. | Vướng chặn cổng 22 trên VPS, bắt cài PortableGit ở mọi gói, và Deploy Key không gọi được Releases API để lưu gói `.db` di chuyển VPS. | Loại. |
| **C. Chỉ đẩy gói `.zip` lên GitHub Releases** | Upload cục `.zip` vào Releases, bỏ trống nhánh `main`. | Mở GitHub không đọc được Sổ tay, không xem được diff từng dòng, muốn lấy dữ liệu train AI phải tải từng cục `.zip` về giải nén. | Loại. |

---

## 4. Thiết Kế Kỹ Thuật Chi Tiết

### 4.1. Cấu trúc Kho GitHub Private của từng doanh nghiệp

```text
<owner>/<company-repo> (Nhánh main — 100% UTF-8 văn bản, nhẹ vài chục KB)
├── README.md                          # Hướng dẫn tiếng Việt đọc kho & cách chép sang VPS mới trong 10 giây
├── manifest.json                      # Metadata phiên bản schema, số lượng bản ghi (không chứa timestamp biến động vô ích)
├── company.json                       # Cấu hình định danh công ty & mẫu ngành
├── CURRENT_RULES.md                   # Quy tắc vận hành hiện hành
├── HO-SO-CAI-TIEN-LUONG.md            # Báo cáo chẩn đoán điểm nghẽn & ROI tổng hợp
├── wiki/                              # 13 trang Sổ tay doanh nghiệp chuẩn hóa
├── ops/                               # Bảng việc, quyết định, sổ phiên (đã lọc secret)
├── .claude/
│   ├── agents/                        # Hồ sơ vai trò nhân sự AI
│   └── skills/                        # Kỹ năng gốc + lớp phủ riêng `rieng-cong-ty.md`
├── ai-learning/                       # NGĂN DỮ LIỆU HỌC AI (Đã ẩn danh SĐT/Email/Secret, chuẩn TRL & Context Evolution)
│   ├── dpo_preferences.jsonl          # Cặp sửa bài {prompt, chosen, rejected, rule_summary, department, industry_template}
│   ├── sft_golden_examples.jsonl      # Bài mẫu điểm cao {industry_template, skill_slug, score, messages, excerpt_markdown}
│   ├── skill_evolutions.jsonl         # Đề xuất nâng cấp SKILL.md được duyệt / bị bác bỏ kèm lý do
│   ├── eval_rubrics.jsonl             # Chấm chéo 5 tiêu chí + three_fixes + hiệu năng model_eval_ledger
│   └── domain_knowledge.jsonl         # Ký ức miền ngành đã duyệt (bỏ norm_blob/vector) + câu hỏi chủ đã giải đáp
└── company-ledger/                    # NGĂN SỔ SÁCH VẬN HÀNH RIÊNG CỦA KHÁCH (Tách biệt khỏi ai-learning/)
    ├── finance_ledger.jsonl           # orders_ledger, bank_statement_lines, ledger_adjustments, cost_entries, accountant_messages
    └── operations_state.jsonl         # office_tasks, office_roster, trust_ladder, skill_trust_levels, onboarding_steps, handoffs

[GitHub Releases -> Tag: `latest-backup`]
└── vps-migrate-<slug>-<YYYYMMDD-HHMMSS>.zip   # Chứa nguyên cây thư mục công ty + `.memory/office_brain.db` chụp nóng sạch sẽ
```

### 4.2. Lưu trữ Khóa & Các Endpoint API mới (`server.py` & `vnOfficeBridge.ts`)
- **Lưu cấu hình ngoài workspace (`%LOCALAPPDATA%\ai-office\secrets\<slug>.env`)**:
  - `AI_OFFICE_GITHUB_REPO` (chấp nhận cả `ten-khach/kho-nho` lẫn `https://github.com/ten-khach/kho-nho.git`, chuẩn hóa về `owner/repo`).
  - `AI_OFFICE_GITHUB_TOKEN` (Fine-Grained PAT `github_pat_...` hoặc Classic PAT `ghp_...`).
  - `AI_OFFICE_GITHUB_BRANCH` (mặc định `main`).
- **Mở rộng module mới `src/ai_office/github_backup.py` & tích hợp vào `company_backup.py`**:
  - `GET /api/v4/backup/status`: Trả thêm khối `github` (`configured`, `repo`, `branch`, `token_masked`, `token_expires_at`, `token_days_remaining`, `token_expiring_soon`, `last_commit_sha`, `last_commit_url`, `last_release_url`, `last_synced_at`, `last_error`).
  - `POST /api/v4/backup/config`: Hỗ trợ lưu cấu hình GitHub (`github_repo`, `github_token`, `github_branch`) song song với `hub_url` cũ để không gãy tương thích.
  - `POST /api/v4/backup/github/test`: Gọi `GET https://api.github.com/repos/{owner}/{repo}` kiểm tra kết nối, quyền ghi (`permissions.push`), nhánh mặc định, và hạn Token (`GitHub-Authentication-Token-Expiration`) mà chưa ghi dữ liệu.
  - `POST /api/v4/backup/create`: Tạo gói `.zip` cục bộ + nếu `sync_now=True` và đã cấu hình GitHub thì thực thi đồng bộ nguyên tử lên nhánh `main` + cập nhật Release `latest-backup` (bảo vệ bằng khóa tệp `.sync.lock` chống chạy chồng chéo).

### 4.3. Nhịp Tự Động Hóa & Quy Trình Cứu Hộ Khi Hư VPS (`cli.py` + `run-scheduled-ops.ps1`)
1. **Lệnh CLI đồng bộ `ai-office backup-sync --workspace <path>`** trong `src/ai_office/cli.py`: Chạy không tốn token AI, trả JSON kết quả rõ ràng.
2. **Lệnh CLI cứu hộ 1 dòng `ai-office restore-github --workspace <path> --repo <owner/repo> [--token <pat>]`** (dùng khi cháy/hư VPS cũ phải sang VPS mới hoặc hỏng file `.db`):
   - **Tầng 1**: Tải gói `vps-migrate-*.zip` từ thẻ Release `latest-backup` trên kho GitHub, kiểm tra `PRAGMA quick_check` và khôi phục nguyên trạng `.memory/office_brain.db` + cây thư mục công ty.
   - **Tầng 2 (Bù dữ liệu phát sinh trong ngày & Dự phòng kép)**: Kéo tiếp cây nhánh `main` mới nhất đè lên `wiki/`, `ops/`, `.claude/` và nạp bù (`INSERT OR REPLACE`) các bản ghi mới hơn từ `company-ledger/*.jsonl` + `ai-learning/domain_knowledge.jsonl` vào `office_brain.db` (tự tạo mới `office_brain.db` từ `.jsonl` kể cả trong trường hợp thẻ Release bị ai đó xóa nhầm).
3. **Ca trực 03:00 sáng trong `deploy/windows-vps/run-scheduled-ops.ps1` (`Invoke-Job03h`)**: Sau bước sao lưu cục bộ, gọi `Invoke-OfficeCliDirect -CliArgs @('--workspace', $workspacePath, 'backup-sync')` — nếu công ty đã gắn GitHub thì tự động đẩy bản mới trong ngày lên GitHub; nếu chưa gắn GitHub thì ghi nhận `skipped (github_not_configured)` sạch sẽ với mã thoát `0`.
4. **Đồng bộ ngầm khi chủ doanh nghiệp duyệt tri thức trên Web**: Khi gọi `/api/v4/wiki/approve`, `PUT /api/v4/wiki/page` (`approve_immediately=True`), hoặc `/api/v4/skills/proposals/resolve` (`approve`), kích hoạt luồng nền nhẹ (`threading.Thread(..., daemon=True)`) đẩy thay đổi văn bản + `.jsonl` lên nhánh `main` (~1–2 giây), để dành việc đóng gói `.zip` nặng lên Releases cho nút bấm tay và ca 03:00 sáng nhằm tiết kiệm băng thông.

### 4.4. Giao diện Web Portal v2 (`KnowledgeBackupPage.tsx` & Cảnh báo Hết hạn Token)
- Nâng cấp thẻ kết nối trong tab **Sao Lưu Dữ Liệu** thành **Sao Lưu Đám Mây GitHub Riêng Của Doanh Nghiệp**:
  - Ô nhập **Địa chỉ kho GitHub** (VD: `https://github.com/ten-cong-ty/bo-nho-doanh-nghiep`) + **Mã kết nối GitHub (`github_pat_...` / `ghp_...`)** kèm hướng dẫn 3 bước ngắn gọn cho người không chuyên tạo kho Private & lấy mã.
  - Nút **"Kiểm tra kết nối"**, **"Lưu cài đặt"**, và **"Sao lưu lên GitHub ngay"**.
  - Hiển thị rõ: Trạng thái đồng bộ gần nhất, đường dẫn mở thẳng kho GitHub / gói chuyển VPS, và hộp cảnh báo màu vàng nếu Token còn dưới 14 ngày hiệu lực.

---

## 5. Phần Giao Cho Người Thi Công Quyết Định (Builder's Calls — Đã Rà Soát Builder Check)

*(Tự rà soát theo tiêu chuẩn Builder Check: không còn câu hỏi mở nào làm thay đổi kiến trúc cần hỏi lại chủ dự án; các chi tiết kỹ thuật dưới đây được chốt sẵn cho bước lập kế hoạch thi công)*:
1. **Giới hạn tệp lẻ trong `nhat-ky/` và `ops/reports/`**: Chỉ đưa vào nhánh `main` các tệp văn bản `< 512 KB` và trong vòng 30 ngày gần nhất của `nhat-ky/` / `ops/reports/` để kho Git không tích tụ log scheduler vô hạn theo năm tháng.
2. **Thứ tự dòng cố định (Deterministic Ordering)**: Mọi tệp `.jsonl` trong `ai-learning/` và `company-ledger/` đều sắp xếp tăng dần theo khóa chính (`ORDER BY id ASC` hoặc khóa chính tương ứng) để Git chỉ ghi nhận đúng những dòng mới phát sinh ở cuối tệp.
3. **Timeout mạng & An toàn SSRF**: Chỉ cho phép gọi HTTPS tới đúng 2 tên miền cứng `api.github.com` và `uploads.github.com` (timeout 20 giây cho API JSON, 60 giây cho upload `.zip` lên Releases), tắt tự động chuyển hướng mang theo header `Authorization`.
