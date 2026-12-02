import type { DioramaCharacterStyle, DioramaMoodId } from '../constants.js';
import { DIORAMA_MOOD_PRESETS, VN_BADGE_COLORS } from '../constants.js';
import type { StationDrawerTab } from '../office/diorama/DioramaCanvas.js';

export type OfficeViewMode = 'flat' | 'diorama';

export interface VnTopControlBarProps {
  viewMode: OfficeViewMode;
  onToggleViewMode: (next: OfficeViewMode) => void;
  mood: DioramaMoodId;
  onMoodChange: (mood: DioramaMoodId) => void;
  characterStyle?: DioramaCharacterStyle;
  onToggleCharacterStyle?: () => void;
  onResetCamera: () => void;
  activeDrawerTab: StationDrawerTab | null;
  onOpenStation: (tab: StationDrawerTab) => void;
  pendingRedLaneCount: number;
  onTriggerDemoChoreo: () => void;
  onBackToCrm?: () => void;
  isMobile?: boolean;
}

const MOOD_KEYS: readonly DioramaMoodId[] = ['sunny_afternoon', 'golden_sunset', 'night_shift'];

export function VnTopControlBar({
  viewMode,
  onToggleViewMode,
  mood,
  onMoodChange,
  characterStyle = 'chibi',
  onToggleCharacterStyle,
  onResetCamera,
  activeDrawerTab,
  onOpenStation,
  pendingRedLaneCount,
  onTriggerDemoChoreo,
  onBackToCrm,
  isMobile = false,
}: VnTopControlBarProps) {
  return (
    <div
      className="absolute top-8 left-1/2 -translate-x-1/2 z-20 flex flex-wrap items-center justify-center gap-4 px-6 py-4 pixel-panel border-2 border-border select-none"
      data-testid="vn-top-control-bar"
    >
      {onBackToCrm && (
        <button
          type="button"
          data-testid="btn-back-to-crm"
          onClick={onBackToCrm}
          className="px-5 py-2 text-xs font-bold border border-accent bg-accent text-white cursor-pointer"
        >
          ← Quản Trị CRM
        </button>
      )}

      {/* 2D Pixel <-> 3D Cozy Diorama Toggle */}
      <div className="flex items-center border border-border bg-bg p-1 gap-1">
        <button
          type="button"
          data-testid="btn-view-2d"
          onClick={() => onToggleViewMode('flat')}
          className={`px-6 py-2 text-xs cursor-pointer transition-colors ${
            viewMode === 'flat' ? 'bg-accent text-white font-bold' : 'text-text-muted hover:text-text'
          }`}
        >
          2D Pixel
        </button>
        <button
          type="button"
          data-testid="btn-view-3d"
          onClick={() => onToggleViewMode('diorama')}
          className={`px-6 py-2 text-xs cursor-pointer transition-colors ${
            viewMode === 'diorama'
              ? 'bg-accent text-white font-bold'
              : 'text-text-muted hover:text-text'
          }`}
        >
          3D Diorama
        </button>
      </div>

      {/* 3D Mood, Character Style & Camera Controls */}
      {viewMode === 'diorama' && (
        <div className="flex items-center gap-2 border-l border-border pl-4">
          {MOOD_KEYS.map((mKey) => (
            <button
              key={mKey}
              type="button"
              data-testid={`btn-mood-${mKey}`}
              onClick={() => onMoodChange(mKey)}
              className={`px-4 py-2 text-2xs border cursor-pointer ${
                mood === mKey
                  ? 'border-accent bg-surface text-text font-bold'
                  : 'border-border text-text-muted hover:text-text'
              }`}
            >
              {DIORAMA_MOOD_PRESETS[mKey].label}
            </button>
          ))}
          {onToggleCharacterStyle && (
            <button
              type="button"
              data-testid="btn-char-style-toggle"
              onClick={onToggleCharacterStyle}
              title="Đổi phong cách nhân vật 3D: Chibi 3D <-> 3D Pixel (Voxel)"
              className="px-4 py-2 text-2xs border border-accent bg-surface text-text font-bold cursor-pointer"
            >
              {characterStyle === 'chibi' ? 'NV: Chibi 3D' : 'NV: 3D Pixel'}
            </button>
          )}
          {!isMobile && (
            <button
              type="button"
              data-testid="btn-reset-3d-camera"
              onClick={onResetCamera}
              title="Đặt lại góc nhìn 360° (Phím V để đổi 2D/3D)"
              className="px-4 py-2 text-2xs border border-border text-text-muted hover:text-text cursor-pointer"
            >
              360°
            </button>
          )}
        </div>
      )}

      {/* Interactive Executive Stations */}
      <div className="flex items-center gap-2 border-l border-border pl-4">
        <button
          type="button"
          data-testid="btn-station-ceo"
          onClick={() => onOpenStation('ceo')}
          className="px-5 py-2 text-2xs border cursor-pointer flex items-center gap-2"
          style={{
            background: activeDrawerTab === 'ceo' ? VN_BADGE_COLORS.dangerBg : undefined,
            borderColor: VN_BADGE_COLORS.dangerBorder,
          }}
        >
          <span>Bàn CEO</span>
          {pendingRedLaneCount > 0 && (
            <span
              className="px-2 py-0.5 text-2xs font-bold"
              style={{ background: VN_BADGE_COLORS.dangerBorder, color: VN_BADGE_COLORS.infoBg }}
            >
              {pendingRedLaneCount}
            </span>
          )}
        </button>

        <button
          type="button"
          data-testid="btn-station-tasks"
          onClick={() => onOpenStation('tasks')}
          className={`px-5 py-2 text-2xs border cursor-pointer ${
            activeDrawerTab === 'tasks'
              ? 'border-accent bg-surface text-text font-bold'
              : 'border-border text-text hover:border-accent'
          }`}
        >
          Trợ Lý & Tasks
        </button>

        <button
          type="button"
          data-testid="btn-station-memory"
          onClick={() => onOpenStation('memory')}
          className={`px-5 py-2 text-2xs border cursor-pointer ${
            activeDrawerTab === 'memory'
              ? 'border-accent bg-surface text-text font-bold'
              : 'border-border text-text hover:border-accent'
          }`}
        >
          Tủ Hồ Sơ
        </button>

        {!isMobile && (
          <button
            type="button"
            data-testid="btn-station-finance"
            onClick={() => onOpenStation('finance')}
            className={`px-5 py-2 text-2xs border cursor-pointer ${
              activeDrawerTab === 'finance'
                ? 'border-accent bg-surface text-text font-bold'
                : 'border-border text-text hover:border-accent'
            }`}
          >
            Kế Toán & ROI
          </button>
        )}

        <button
          type="button"
          data-testid="btn-demo-choreo"
          onClick={onTriggerDemoChoreo}
          title="Kích hoạt nhân vật đi bộ bàn giao & chấm chéo trực tiếp"
          className="px-5 py-2 text-2xs border cursor-pointer font-bold"
          style={{
            background: VN_BADGE_COLORS.successBg,
            borderColor: VN_BADGE_COLORS.successBorder,
          }}
        >
          Bàn Giao Thử
        </button>
      </div>
    </div>
  );
}
