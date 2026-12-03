// typescript ~5.9 / pixel-office/webview-ui/test/humanizeBusinessText.test.ts / TDD for Zero-Emoji & Non-Tech Business Humanizer
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import {
  formatDepartmentLabel,
  formatRoleDisplayName,
  formatRosterPresetLabel,
  formatSkillDisplayName,
  formatTaskStatusMeta,
  formatWikiDocMeta,
  parseDaily21hDigest,
  parseDecisionForOwner,
  stripEmojisAndControlNoise,
} from '../src/portal-v2/lib/humanizeBusinessText.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORTAL_V2_DIR = path.resolve(__dirname, '../src/portal-v2');

function collectSourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...collectSourceFiles(full));
    } else if (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) {
      out.push(full);
    }
  }
  return out;
}

describe('Zero-Emoji & Non-Tech Business Humanizer (humanizeBusinessText)', () => {
  it('strips emojis, duplicate `[DEC-...]` backticks, and extracts `[FACT-...]` & financial metrics cleanly', () => {
    const parsed = parseDecisionForOwner({
      id: 'DEC-261202-02',
      date: '2026-12-02',
      department: 'ads',
      lane: '🔴 Làn Đỏ',
      proposal:
        '`[DEC-261202-02]` Xin bật ngân sách thử nghiệm Quảng cáo Tin nhắn 2.000.000đ (ngưỡng cắt lỗ 400.000đ) [FACT-002]',
      state: 'pending',
    });

    expect(parsed.cleanTitle).toBe(
      'Xin bật ngân sách thử nghiệm Quảng cáo Tin nhắn 2.000.000đ (ngưỡng cắt lỗ 400.000đ)',
    );
    expect(parsed.cleanTitle).not.toContain('`');
    expect(parsed.cleanTitle).not.toContain('DEC-261202-02');
    expect(parsed.cleanTitle).not.toContain('[FACT-002]');
    expect(parsed.laneLabel).toBe('Làn Đỏ · Cần Chủ duyệt');
    expect(parsed.laneLabel).not.toContain('🔴');
    expect(parsed.departmentLabel).toBe('Phòng Quảng cáo');
    expect(parsed.budgetAmount).toBe('2.000.000đ');
    expect(parsed.stopLossAmount).toBe('400.000đ');
    expect(parsed.evidenceBadges).toEqual([
      {
        kind: 'verified',
        code: 'FACT-002',
        label: 'Đã đối chiếu dữ liệu thật',
      },
    ]);
  });

  it('transforms raw 21:00 mobile report text into 4 clean, emoji-free structured executive sections', () => {
    const digest = parseDaily21hDigest({
      sections: {
        '1_xong_hom_nay': ['Bài đăng công khai & Ngân sách Ads thử nghiệm 2.000.000đ'],
        '2_dang_ket': ['Không có'],
        '3_cho_ban_duyet': [
          'DEC-261202-02 [ads]: `[DEC-261202-02]` Xin bật ngân sách thử nghiệm Quảng cáo Tin nhắn 2.000.000đ (ngưỡng cắt lỗ 400.000đ) [FACT-002]',
        ],
        '4_ngay_mai': [
          'Kịch bản Video ngắn 45s Hook-Story-Offer cho TikTok & Reels',
          'Quét 3 nỗi đau nguyên văn của khách hàng ngành Bán hàng Online',
        ],
      },
      formatted_text:
        '📱 TỔNG KẾT 21:00 (VỪA 1 MÀN HÌNH ĐIỆN THOẠI)\n1. XONG HÔM NAY: Bài đăng công khai',
    });

    expect(digest.doneToday).toEqual([
      'Bài đăng công khai & Ngân sách Ads thử nghiệm 2.000.000đ',
    ]);
    expect(digest.blockers).toEqual([]);
    expect(digest.awaitingApproval).toHaveLength(1);
    expect(digest.awaitingApproval[0]).not.toContain('`');
    expect(digest.awaitingApproval[0]).not.toContain('[FACT-002]');
    expect(digest.awaitingApproval[0]).not.toContain('[ads]');
    expect(digest.awaitingApproval[0]).toContain('Phòng Quảng cáo');
    expect(digest.tomorrowPlan).toHaveLength(2);
    expect(stripEmojisAndControlNoise('📱 🔴 🟡 🟢 ⛓ 🔒 TỔNG KẾT')).toBe('TỔNG KẾT');
  });

  it('maps technical role slugs, skill slugs, task statuses, and wiki paths to plain Vietnamese labels', () => {
    expect(formatDepartmentLabel('content')).toBe('Đội Nội dung');
    expect(formatRoleDisplayName('nghien-cuu')).toBe('Nghiên cứu Thị trường');
    expect(formatRoleDisplayName('leader')).toBe('Trưởng phòng Chiến lược');
    expect(formatSkillDisplayName('chien-luoc-thuong-hieu')).toBe('Chiến lược thương hiệu');
    expect(formatSkillDisplayName('lap-ke-hoach-muc-tieu')).toBe('Lập kế hoạch mục tiêu');
    expect(formatSkillDisplayName('dieu-phoi-bang-viec')).toBe('Điều phối bảng việc');
    expect(formatSkillDisplayName('bao-cao-dieu-hanh')).toBe('Báo cáo điều hành');
    expect(formatSkillDisplayName('mo-doan-chat')).toBe('Mở phiên làm việc');
    expect(formatSkillDisplayName('ke-hoach-chien-dich')).toBe('Kế hoạch chiến dịch');
    expect(formatSkillDisplayName('cong-kiem-duyet')).toBe('Cổng kiểm duyệt chất lượng');
    expect(formatSkillDisplayName('doc-pheu-kpi')).toBe('Đọc phễu chuyển đổi & KPI');
    expect(formatSkillDisplayName('quet-noi-dau')).toBe('Quét nỗi đau khách hàng');
    expect(formatSkillDisplayName('ho-so-doi-thu')).toBe('Phân tích hồ sơ đối thủ');
    expect(formatSkillDisplayName('chan-dung-khach-hang')).toBe('Chân dung khách hàng');
    expect(formatSkillDisplayName('quet-xu-huong')).toBe('Quét xu hướng thị trường');
    // Fallback when backend sends `name === slug`
    expect(formatSkillDisplayName('chien-luoc-thuong-hieu', 'chien-luoc-thuong-hieu')).toBe(
      'Chiến lược thương hiệu',
    );
    // Smart Vietnamese token fallback for brand-new custom skill slugs
    expect(formatSkillDisplayName('cham-soc-khach-tuan')).toBe('Chăm sóc khách tuần');
    expect(formatRosterPresetLabel('modular_v5')).toBe('Đội hình Mô-đun Linh hoạt');
    expect(formatTaskStatusMeta('in_progress').label).toBe('Đang làm');
    expect(formatTaskStatusMeta('not_started').label).toBe('Mới giao');
    expect(formatTaskStatusMeta('awaiting_ops').label).toBe('Chờ dán link thật');
    expect(formatWikiDocMeta('wiki/ho-so-doanh-nghiep.md').title).toBe('Hồ sơ Doanh nghiệp');
    expect(formatWikiDocMeta('wiki/thuong-hieu.md').title).toBe(
      'Chiến lược & Định vị Thương hiệu',
    );
    expect(formatWikiDocMeta('.claude/skills/chien-luoc-thuong-hieu/SKILL.md').title).toBe(
      'Kỹ năng: Chiến lược thương hiệu',
    );
  });

  it('enforces ZERO emojis across all Portal v2 and Spatial Drawer TypeScript/TSX source files', () => {
    const emojiRegex = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
    const vnDir = path.resolve(__dirname, '../src/vn');
    const files = [...collectSourceFiles(PORTAL_V2_DIR), ...collectSourceFiles(vnDir)];
    expect(files.length).toBeGreaterThan(22);

    const violations: string[] = [];
    for (const file of files) {
      if (file.endsWith('humanizeBusinessText.ts')) continue;
      const content = fs.readFileSync(file, 'utf-8');
      const lines = content.split(/\r?\n/);
      lines.forEach((line, idx) => {
        if (emojiRegex.test(line)) {
          violations.push(`${path.relative(PORTAL_V2_DIR, file)}:${idx + 1}: ${line.trim()}`);
        }
      });
    }
    expect(violations).toEqual([]);
  });
});
