
import type {Direction, LayoutConfig, SlotLayout, Vec2} from './model.js';

export const DEG = Math.PI / 180;

export function normalizeAngle(angle: number): number {
  let a = angle % 360;
  if (a > 180) a -= 360;
  if (a <= -180) a += 360;
  return a;
}

/** 角度（度，0=东，逆时针为正）对应的单位向量。 */
export function unit(angleDeg: number): Vec2 {
  const r = angleDeg * DEG;
  return {x: Math.cos(r), y: Math.sin(r)};
}

export function bearing(from: Vec2, to: Vec2): number {
  return normalizeAngle(Math.atan2(to.y - from.y, to.x - from.x) / DEG);
}

export function distance(a: Vec2, b: Vec2): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export interface FrameComponents {
  /** 沿参照朝向（前方）的分量，米；正=在前 */
  forward: number;
  /** 沿参照右方的分量，米；正=在右 */
  right: number;
  /** 从前方朝右量的相对方位角（度，(-180,180]），正=偏右 */
  phi: number;
  distance: number;
}

/**
 * 计算目标相对某个参照朝向的方位分量。
 * 参照系可以是观众站位朝向（viewer），也可以是作品自身 frontAngle（work）：
 * 二者使用同一套“面朝方向 + 右手方向（朝向角 - 90°）”几何。
 */
export function relativeFrame(target: Vec2, from: Vec2, facingAngle: number): FrameComponents {
  const forwardVector = unit(facingAngle);
  const rightVector = unit(facingAngle - 90);
  const v = {x: target.x - from.x, y: target.y - from.y};
  const forward = v.x * forwardVector.x + v.y * forwardVector.y;
  const right = v.x * rightVector.x + v.y * rightVector.y;
  const phi = normalizeAngle(Math.atan2(right, forward) / DEG);
  return {forward, right, phi, distance: Math.hypot(v.x, v.y)};
}

export type Sector =
  | 'front' | 'front-right' | 'right' | 'back-right'
  | 'back' | 'back-left' | 'left' | 'front-left';

export function sectorOf(phi: number): Sector {
  const a = Math.abs(normalizeAngle(phi));
  if (a < 22.5) return 'front';
  if (a < 67.5) return phi > 0 ? 'front-right' : 'front-left';
  if (a < 112.5) return phi > 0 ? 'right' : 'left';
  if (a < 157.5) return phi > 0 ? 'back-right' : 'back-left';
  return 'back';
}

export interface SlotRelation {
  slot: SlotLayout;
  workId: string;
  phi: number;
  forward: number;
  right: number;
  distance: number;
  sector: Sector;
  /** 是否落在该方位说法的侧向/方向窗口内 */
  matches: boolean;
  matchReason: string;
}

export function relationsInFrame(
  layout: LayoutConfig,
  frameOrigin: Vec2,
  frameFacing: number,
  slots: readonly SlotLayout[],
): SlotRelation[] {
  return slots.map(slot => {
    const c = relativeFrame(slot.position, frameOrigin, frameFacing);
    const sector = sectorOf(c.phi);
    const inView = Math.abs(c.phi) <= layout.viewConeDegrees;
    return {
      slot,
      workId: slot.workId,
      phi: c.phi,
      forward: c.forward,
      right: c.right,
      distance: c.distance,
      sector,
      matches: false,
      matchReason: inView ? '视野锥内' : '超出视野锥',
    };
  });
}

/** 方位说法与相对方位角的匹配规则：右/左按侧向半平面（含前右、后右），前/后/对面按轴区。 */
export function directionMatches(direction: Direction, relation: SlotRelation, deadZone: number): boolean {
  const {phi} = relation;
  switch (direction) {
    case 'right':
      // 右半平面：从右前（phi≈+45）到右后（phi≈+156）都算“右边”
      return phi >= deadZone && phi <= 180;
    case 'left':
      return phi <= -deadZone && phi >= -180;
    case 'front':
      return Math.abs(phi) <= 45;
    case 'back':
      return Math.abs(phi) >= 135;
    case 'opposite':
      return Math.abs(phi) <= 45 && relation.forward > 0;
  }
}

export interface DirectionSelection {
  matches: SlotRelation[];
  chosen: SlotRelation | null;
}

/**
 * 在给定参照系的全部展品关系中选出方位说法所指的位置。
 * 同一边有多个候选时，取该侧向分量最极端者（右方取 right 最大），
 * 再以距离近者、编号稳定排序；所有命中关系都保留在报告里。
 */
export function selectDirection(
  relations: readonly SlotRelation[],
  direction: Direction,
  deadZone: number,
  viewCone = 180,
): DirectionSelection {
  const marked = relations.map(r => {
    const inCone = Math.abs(r.phi) <= viewCone;
    const matches = inCone && directionMatches(direction, r, deadZone);
    return {...r, matches, matchReason: matches
      ? `${direction} 窗口命中（phi=${r.phi.toFixed(1)}°，${r.sector}）`
      : inCone ? r.matchReason : '超出视野锥'};
  });
  const hits = marked.filter(r => r.matches);
  const ranked = [...hits].sort((a, b) => {
    if (direction === 'right') {
      return b.right - a.right || a.distance - b.distance || a.slot.id.localeCompare(b.slot.id);
    }
    if (direction === 'left') {
      return a.right - b.right || a.distance - b.distance || a.slot.id.localeCompare(b.slot.id);
    }
    if (direction === 'front' || direction === 'opposite') {
      return Math.abs(a.phi) - Math.abs(b.phi) || a.distance - b.distance || a.slot.id.localeCompare(b.slot.id);
    }
    return Math.abs(a.phi - 180) - Math.abs(b.phi - 180) || a.distance - b.distance || a.slot.id.localeCompare(b.slot.id);
  });
  return {matches: ranked, chosen: ranked[0] ?? null};
}

/** 绕到展柜对面时，在登记站位中找与当前位置相对柜心最对跖的站位。 */
export function oppositeStance(
  layout: LayoutConfig,
  currentStanceId: string | null,
  currentPosition: Vec2,
  caseId?: string,
): {id: string; label: string; position: Vec2; facingAngle: number} | null {
  const current = layout.stances.find(s => s.id === currentStanceId);
  const effectiveCaseId = caseId ?? current?.caseId ?? layout.cases[0]?.id;
  const caseCenter = layout.cases.find(c => c.id === effectiveCaseId)?.center ?? {x: 0, y: 0};
  const origin = current?.position ?? currentPosition;
  const candidates = layout.stances.filter(s => s.id !== currentStanceId &&
    (!effectiveCaseId || !s.caseId || s.caseId === effectiveCaseId));
  if (!candidates.length) return null;
  const fromCenter = {x: origin.x - caseCenter.x, y: origin.y - caseCenter.y};
  const fromLen = Math.hypot(fromCenter.x, fromCenter.y) || 1;
  const score = (s: {position: Vec2}) => {
    const v = {x: s.position.x - caseCenter.x, y: s.position.y - caseCenter.y};
    const len = Math.hypot(v.x, v.y) || 1;
    // 点积越小越对跖
    return (fromCenter.x * v.x + fromCenter.y * v.y) / (fromLen * len);
  };
  const best = [...candidates].sort((a, b) => score(a) - score(b) || a.id.localeCompare(b.id))[0];
  return {id: best.id, label: best.label, position: {...best.position}, facingAngle: best.facingAngle};
}
