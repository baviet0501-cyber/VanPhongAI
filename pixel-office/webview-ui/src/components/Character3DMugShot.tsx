import { useEffect, useSyncExternalStore } from 'react';

import type { DioramaCharacterStyle } from '../constants.js';
import {
  MUGSHOT_3D_BG_GRADIENT,
  MUGSHOT_3D_DROP_SHADOW,
  MUGSHOT_CROP_SIDE_PX,
  MUGSHOT_RENDER_ZOOM,
} from '../constants.js';
import {
  get3DPortraitsVersion,
  getCached3DPortraitUrl,
  request3DPortrait,
  subscribe3DPortraits,
} from '../office/diorama/characterPortraitBaker.js';
import type { AgentVisualProfile } from '../office/types.js';
import { CharacterMugShot } from './CharacterMugShot.js';

interface Character3DMugShotProps {
  agentId: number;
  palette: number;
  repeat: number;
  characterStyle?: DioramaCharacterStyle;
  roleSlug?: string;
  visualProfile?: AgentVisualProfile;
  isSubagent?: boolean;
  zoom?: number;
  cropTop?: number;
}

/**
 * Renders the offscreen-baked 3D headshot of an agent's active 3D model
 * (Cozy Soft Clay Chibi GLB or MagicaVoxel-style 3D Pixel Voxel rig) inside the exact
 * 40x40px mugshot footprint used by AgentCardBar & MobileAgentBar.
 */
export function Character3DMugShot({
  agentId,
  palette,
  repeat,
  characterStyle = 'chibi',
  roleSlug,
  visualProfile,
  isSubagent = false,
  zoom = MUGSHOT_RENDER_ZOOM,
  cropTop,
}: Character3DMugShotProps) {
  const portraitsVersion = useSyncExternalStore(subscribe3DPortraits, get3DPortraitsVersion);
  const portraitUrl = getCached3DPortraitUrl(
    agentId,
    isSubagent,
    characterStyle,
    roleSlug,
    visualProfile,
  );

  useEffect(() => {
    if (!portraitUrl) {
      request3DPortrait(agentId, isSubagent, characterStyle, roleSlug, visualProfile);
    }
  }, [agentId, isSubagent, characterStyle, roleSlug, visualProfile, portraitUrl, portraitsVersion]);

  const side = MUGSHOT_CROP_SIDE_PX * zoom;

  if (!portraitUrl) {
    return <CharacterMugShot palette={palette} repeat={repeat} zoom={zoom} cropTop={cropTop} />;
  }

  return (
    <div
      data-testid="agent-3d-mugshot"
      data-agent-id={agentId}
      data-char-style={characterStyle}
      data-role-slug={roleSlug || undefined}
      className="relative flex items-center justify-center overflow-hidden shrink-0"
      style={{
        width: side,
        height: side,
        borderRadius: characterStyle === 'voxel' ? '4px' : '6px',
        background: MUGSHOT_3D_BG_GRADIENT,
      }}
    >
      <img
        src={portraitUrl}
        alt={`Agent ${agentId}`}
        draggable={false}
        className="block select-none pointer-events-none"
        style={{
          width: side,
          height: side,
          objectFit: 'contain',
          filter: MUGSHOT_3D_DROP_SHADOW,
        }}
      />
    </div>
  );
}
