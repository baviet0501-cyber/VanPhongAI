import { useEffect, useSyncExternalStore } from 'react';

import type { DioramaCharacterStyle } from '../constants.js';
import { MUGSHOT_CROP_SIDE_PX, MUGSHOT_RENDER_ZOOM } from '../constants.js';
import {
  get3DPortraitsVersion,
  getCached3DPortraitUrl,
  request3DPortrait,
  subscribe3DPortraits,
} from '../office/diorama/characterPortraitBaker.js';
import { CharacterMugShot } from './CharacterMugShot.js';

interface Character3DMugShotProps {
  agentId: number;
  palette: number;
  repeat: number;
  characterStyle?: DioramaCharacterStyle;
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
  zoom = MUGSHOT_RENDER_ZOOM,
  cropTop,
}: Character3DMugShotProps) {
  useSyncExternalStore(subscribe3DPortraits, get3DPortraitsVersion);

  useEffect(() => {
    request3DPortrait(agentId, false, characterStyle);
  }, [agentId, characterStyle]);

  const portraitUrl = getCached3DPortraitUrl(agentId, false, characterStyle);
  const side = MUGSHOT_CROP_SIDE_PX * zoom;

  if (!portraitUrl) {
    return <CharacterMugShot palette={palette} repeat={repeat} zoom={zoom} cropTop={cropTop} />;
  }

  return (
    <div
      data-testid="agent-3d-mugshot"
      data-agent-id={agentId}
      data-char-style={characterStyle}
      className="relative flex items-center justify-center overflow-hidden shrink-0"
      style={{
        width: side,
        height: side,
        borderRadius: characterStyle === 'voxel' ? '4px' : '6px',
        background:
          'radial-gradient(circle at 50% 38%, rgba(255, 246, 232, 0.24) 0%, rgba(44, 42, 66, 0.42) 100%)',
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
          filter: 'drop-shadow(0 1px 2px rgba(10, 10, 20, 0.4))',
        }}
      />
    </div>
  );
}
