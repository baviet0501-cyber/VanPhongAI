import fs from "node:fs/promises";
import path from "node:path";

export type AwarenessStage =
  | "UNAWARE"
  | "PROBLEM_AWARE"
  | "SOLUTION_AWARE"
  | "PRODUCT_AWARE"
  | "MOST_AWARE";

export type CarouselParadigmId =
  | "SPECIMEN_JOURNAL"
  | "PRODUCT_NOTEBOOK"
  | "INDEX_SPEC_GRID"
  | "PANORAMA_SEAMLESS_STRIP"
  | "EDITORIAL_DAILY_PAPER"
  | "TRADING_STAT_CARDS"
  | "MINIMAL_BREATHING_BLANK"
  | "AREA_COMPARISON_INFOGRAPHIC";

export interface VisualDirectionSpec {
  paradigmId: CarouselParadigmId;
  titleVi: string;
  aspectRatio: "3:4";
  visualMechanism: string;
  bestForAwareness: AwarenessStage[];
}

export const EIGHT_CAROUSEL_PARADIGMS: VisualDirectionSpec[] = [
  {
    paradigmId: "AREA_COMPARISON_INFOGRAPHIC",
    titleVi: "Đồ Họa Đối Chiếu Trực Quan (Trước / Sau — Cũ / Mới)",
    aspectRatio: "3:4",
    visualMechanism: "Chia đôi tỷ lệ diện tích hoặc trục thời gian làm nổi bật chi phí ẩn của cách làm cũ.",
    bestForAwareness: ["UNAWARE", "PROBLEM_AWARE"]
  },
  {
    paradigmId: "EDITORIAL_DAILY_PAPER",
    titleVi: "Bản Tin Chuyên Ngành Có Chú Thích Nguồn",
    aspectRatio: "3:4",
    visualMechanism: "Bố cục tạp chí biên tập với bút dạ quang gạch chân nỗi đau thật của khách hàng.",
    bestForAwareness: ["UNAWARE", "PROBLEM_AWARE", "SOLUTION_AWARE"]
  },
  {
    paradigmId: "SPECIMEN_JOURNAL",
    titleVi: "Hồ Sơ Bóc Tách Cấu Tạo & Thành Phần Cốt Lõi",
    aspectRatio: "3:4",
    visualMechanism: "Đặt ảnh sản phẩm thật ở tâm kèm đường kẻ chỉ dẫn từng chi tiết kỹ thuật.",
    bestForAwareness: ["SOLUTION_AWARE", "PRODUCT_AWARE"]
  },
  {
    paradigmId: "PRODUCT_NOTEBOOK",
    titleVi: "Sổ Tay Ghi Chép Trải Nghiệm Thực Tế",
    aspectRatio: "3:4",
    visualMechanism: "Nền giấy sáng sạch kết hợp ảnh cắt rời và nhãn dán tóm tắt quy trình sử dụng.",
    bestForAwareness: ["PROBLEM_AWARE", "SOLUTION_AWARE"]
  },
  {
    paradigmId: "PANORAMA_SEAMLESS_STRIP",
    titleVi: "Dải Ảnh Toàn Cảnh Vuốt Mượt Xuyên Khung",
    aspectRatio: "3:4",
    visualMechanism: "Các trang 3:4 ghép sát mép tạo cảm giác kéo liền mạch kích thích vuốt sang trang kế.",
    bestForAwareness: ["SOLUTION_AWARE", "PRODUCT_AWARE"]
  },
  {
    paradigmId: "INDEX_SPEC_GRID",
    titleVi: "Bảng Chỉ Mục Thông Số & Minh Bạch Giá Niêm Yết",
    aspectRatio: "3:4",
    visualMechanism: "Lưới ô vuông rõ ràng trình bày từng gói SKU, quy cách và điều kiện bảo hành.",
    bestForAwareness: ["PRODUCT_AWARE", "MOST_AWARE"]
  },
  {
    paradigmId: "TRADING_STAT_CARDS",
    titleVi: "Bộ Thẻ Chỉ Số Đo Lường & Bằng Chứng Đã Xác Thực",
    aspectRatio: "3:4",
    visualMechanism: "Mỗi thẻ đóng khung 1 con số kiểm chứng từ SSOT kèm bối cảnh áp dụng cụ thể.",
    bestForAwareness: ["PRODUCT_AWARE", "MOST_AWARE"]
  },
  {
    paradigmId: "MINIMAL_BREATHING_BLANK",
    titleVi: "Không Gian Tối Giản Sang Trọng Tôn Vinh Sản Phẩm",
    aspectRatio: "3:4",
    visualMechanism: "Khoảng trắng > 55% diện tích tập trung ánh mắt hoàn toàn vào sản phẩm chủ lực.",
    bestForAwareness: ["MOST_AWARE"]
  }
];

export interface LookLedgerData {
  updatedAt: string;
  recentParadigms: CarouselParadigmId[];
}

function lookLedgerPath(brandRoot: string): string {
  return path.join(brandRoot, "memory", "look-ledger.json");
}

export async function readLookLedger(brandRoot: string): Promise<LookLedgerData> {
  try {
    const raw = await fs.readFile(lookLedgerPath(brandRoot), "utf8");
    return JSON.parse(raw) as LookLedgerData;
  } catch {
    return {
      updatedAt: new Date().toISOString(),
      recentParadigms: []
    };
  }
}

function buildAwarenessHeadline(stage: AwarenessStage, productName: string): string {
  switch (stage) {
    case "UNAWARE":
      return `Dấu hiệu thầm lặng khiến bạn tốn gấp đôi thời gian mỗi tuần mà chưa nhận ra`;
    case "PROBLEM_AWARE":
      return `Vì sao xử lý thủ công vẫn lặp lại lỗi cũ — và cách khóa gọn trong 3 bước`;
    case "SOLUTION_AWARE":
      return `3 tiêu chí phân biệt giải pháp chuẩn hóa bền vững với mẹo chắp vá ngắn hạn`;
    case "PRODUCT_AWARE":
      return `Bên trong ${productName}: Bóc tách chi tiết cơ chế vận hành & chính sách bảo vệ rủi ro`;
    case "MOST_AWARE":
      return `Bảng quy cách niêm yết của ${productName} & hướng dẫn bắt đầu ngay trong 5 phút`;
  }
}

export interface CarouselSlideSpec {
  slideNumber: number;
  dimensionsPx: "1080x1440";
  headline: string;
  visualDirection: string;
  accentHex: string;
}

/**
 * Distilled from alchaincyf/huashu-design v3.4 + coreyhaines31/marketingskills (ad-creative):
 * 1. Reads memory/look-ledger.json to avoid repeating recently shipped layouts.
 * 2. Presents 3 distinct candidate directions ("3-Direction Rule") and selects the top match.
 * 3. Generates a 5-slide 3:4 carousel blueprint with awareness-matched headlines.
 */
export async function proposeThreeVisualDirectionsAndPick(
  brandRoot: string,
  input: {
    awarenessStage: AwarenessStage;
    productName: string;
    primaryHex: string;
  }
): Promise<{
  threeCandidates: [VisualDirectionSpec, VisualDirectionSpec, VisualDirectionSpec];
  selectedDirection: VisualDirectionSpec;
  selectedCarouselSlides: CarouselSlideSpec[];
}> {
  const ledger = await readLookLedger(brandRoot);
  const blockedRecent = new Set(ledger.recentParadigms.slice(0, 3));

  const freshPool = EIGHT_CAROUSEL_PARADIGMS.filter((p) => !blockedRecent.has(p.paradigmId));
  const rankedPool = [...freshPool].sort((a, b) => {
    const aFit = a.bestForAwareness.includes(input.awarenessStage) ? 1 : 0;
    const bFit = b.bestForAwareness.includes(input.awarenessStage) ? 1 : 0;
    return bFit - aFit;
  });

  const threeCandidates = [
    rankedPool[0] ?? EIGHT_CAROUSEL_PARADIGMS[0]!,
    rankedPool[1] ?? EIGHT_CAROUSEL_PARADIGMS[1]!,
    rankedPool[2] ?? EIGHT_CAROUSEL_PARADIGMS[2]!
  ] as [VisualDirectionSpec, VisualDirectionSpec, VisualDirectionSpec];

  const selectedDirection = threeCandidates[0];

  const coverHeadline = buildAwarenessHeadline(input.awarenessStage, input.productName);
  const selectedCarouselSlides: CarouselSlideSpec[] = [
    {
      slideNumber: 1,
      dimensionsPx: "1080x1440",
      headline: coverHeadline,
      visualDirection: `[Bìa ${selectedDirection.paradigmId}] ${selectedDirection.visualMechanism}`,
      accentHex: input.primaryHex
    },
    {
      slideNumber: 2,
      dimensionsPx: "1080x1440",
      headline: "Thực trạng gây thất thoát thời gian & chi phí phổ biến",
      visualDirection: "Đối chiếu cụ thể tình huống thực tế của khách hàng mục tiêu.",
      accentHex: input.primaryHex
    },
    {
      slideNumber: 3,
      dimensionsPx: "1080x1440",
      headline: `Cơ chế giải quyết trực diện từ ${input.productName}`,
      visualDirection: "Sơ đồ bóc tách 3 điểm cốt lõi rõ ràng, không dùng biểu tượng cảm xúc.",
      accentHex: input.primaryHex
    },
    {
      slideNumber: 4,
      dimensionsPx: "1080x1440",
      headline: "Thông số niêm yết & bằng chứng kiểm định từ hồ sơ SSOT",
      visualDirection: "Khung thông tin minh bạch kèm điều kiện bảo hành/đổi trả.",
      accentHex: input.primaryHex
    },
    {
      slideNumber: 5,
      dimensionsPx: "1080x1440",
      headline: "Bước tiếp theo rõ ràng dành cho bạn",
      visualDirection: "Thẻ kêu gọi hành động sạch gọn dẫn thẳng về kênh tư vấn chính thức.",
      accentHex: input.primaryHex
    }
  ];

  // Record in Look Ledger (keep latest 6 entries)
  const nextLedger: LookLedgerData = {
    updatedAt: new Date().toISOString(),
    recentParadigms: [
      selectedDirection.paradigmId,
      ...ledger.recentParadigms.filter((id) => id !== selectedDirection.paradigmId)
    ].slice(0, 6)
  };
  await fs.mkdir(path.dirname(lookLedgerPath(brandRoot)), { recursive: true });
  await fs.writeFile(lookLedgerPath(brandRoot), JSON.stringify(nextLedger, null, 2) + "\n", "utf8");

  return {
    threeCandidates,
    selectedDirection,
    selectedCarouselSlides
  };
}
