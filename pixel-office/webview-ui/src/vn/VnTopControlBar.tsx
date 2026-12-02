// typescript ~5.9 / pixel-office/webview-ui/src/vn/VnTopControlBar.tsx / Spatial Office Floating Command Bar
import './vn-hud.css';

import type { DioramaCharacterStyle, DioramaMoodId } from '../constants.js';
import { DIORAMA_MOOD_PRESETS } from '../constants.js';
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
    <div className="vn-hud-bar" data-testid="vn-top-control-bar">
      {onBackToCrm && (
        <>
          <button
            type="button"
            data-testid="btn-back-to-crm"
            onClick={onBackToCrm}
            className="vn-hud-back-btn"
          >
            ← Quản Trị CRM
          </button>
          <span className="vn-hud-divider" />
        </>
      )}

      {/* 2D Pixel <-> 3D Cozy Diorama Segmented Switcher */}
      <div className="vn-hud-segmented" role="group" aria-label="Chế độ hiển thị 2D hoặc 3D">
        <button
          type="button"
          data-testid="btn-view-2d"
          data-active={viewMode === 'flat' ? 'true' : 'false'}
          onClick={() => onToggleViewMode('flat')}
          className="vn-hud-seg-btn"
        >
          2D Pixel
        </button>
        <button
          type="button"
          data-testid="btn-view-3d"
          data-active={viewMode === 'diorama' ? 'true' : 'false'}
          onClick={() => onToggleViewMode('diorama')}
          className="vn-hud-seg-btn"
        >
          3D Diorama
        </button>
      </div>

      <button
        type="button"
        data-testid="btn-fit-room"
        onClick={onResetCamera}
        title="Căn giữa & nhìn bao quát toàn phòng"
        className="vn-hud-btn"
      >
        Toàn phòng
      </button>

      {/* 3D Mood, Character Style & Camera Controls */}
      {viewMode === 'diorama' && (
        <>
          <span className="vn-hud-divider" />
          <div className="vn-hud-group">
            {MOOD_KEYS.map((mKey) => (
              <button
                key={mKey}
                type="button"
                data-testid={`btn-mood-${mKey}`}
                data-active={mood === mKey ? 'true' : 'false'}
                onClick={() => onMoodChange(mKey)}
                className="vn-hud-btn"
              >
                {DIORAMA_MOOD_PRESETS[mKey].label}
              </button>
            ))}
            {onToggleCharacterStyle && (
              <button
                type="button"
                data-testid="btn-char-style-toggle"
                data-active="true"
                onClick={onToggleCharacterStyle}
                title="Đổi phong cách nhân vật 3D: Chibi 3D <-> 3D Pixel (Voxel)"
                className="vn-hud-btn"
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
                className="vn-hud-btn"
              >
                Góc 360°
              </button>
            )}
          </div>
        </>
      )}

      <span className="vn-hud-divider" />

      {/* Interactive Executive Stations */}
      <div className="vn-hud-group">
        <button
          type="button"
          data-testid="btn-station-ceo"
          data-tone="ceo"
          data-active={activeDrawerTab === 'ceo' ? 'true' : 'false'}
          onClick={() => onOpenStation('ceo')}
          className="vn-hud-btn"
        >
          <span>Bàn CEO</span>
          {pendingRedLaneCount > 0 && (
            <span className="vn-hud-count-badge">{pendingRedLaneCount}</span>
          )}
        </button>

        <button
          type="button"
          data-testid="btn-station-tasks"
          data-active={activeDrawerTab === 'tasks' ? 'true' : 'false'}
          onClick={() => onOpenStation('tasks')}
          className="vn-hud-btn"
        >
          Giao việc &amp; Tasks
        </button>

        <button
          type="button"
          data-testid="btn-station-memory"
          data-active={activeDrawerTab === 'memory' ? 'true' : 'false'}
          onClick={() => onOpenStation('memory')}
          className="vn-hud-btn"
        >
          Tủ Hồ Sơ
        </button>

        {!isMobile && (
          <button
            type="button"
            data-testid="btn-station-finance"
            data-active={activeDrawerTab === 'finance' ? 'true' : 'false'}
            onClick={() => onOpenStation('finance')}
            className="vn-hud-btn"
          >
            Kế Toán &amp; ROI
          </button>
        )}

        <button
          type="button"
          data-testid="btn-demo-choreo"
          data-tone="demo"
          onClick={onTriggerDemoChoreo}
          title="Kích hoạt nhân vật đi bộ bàn giao & chấm chéo trực tiếp"
          className="vn-hud-btn"
        >
          Bàn Giao Thử
        </button>
      </div>
    </div>
  );
}
