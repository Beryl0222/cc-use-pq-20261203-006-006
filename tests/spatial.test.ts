
import {strict as a} from 'node:assert';
import {spawnSync} from 'node:child_process';
import {mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import test from 'node:test';
import {readCatalogue} from '../src/contract/read.js';
import {evaluateSpatial} from '../src/spatial/evaluate.js';
import {relativeFrame, selectDirection, normalizeAngle} from '../src/spatial/geometry.js';
import {extractScript, SpatialNames} from '../src/spatial/extract.js';
import {readLayout, readRoutes, type LayoutConfig, type RoutesConfig} from '../src/spatial/model.js';
import type {SpatialReport} from '../src/spatial/spatial-report-types.js';
import {fixture} from './support.js';

const examples = new URL('../../examples/spatial/', import.meta.url);

async function loadFixture(): Promise<{layout: LayoutConfig; routes: RoutesConfig; report: SpatialReport}> {
  const layoutRaw = JSON.parse(await readFile(new URL('layout.json', examples), 'utf8'));
  const routesRaw = JSON.parse(await readFile(new URL('routes.json', examples), 'utf8'));
  const layout = readLayout(layoutRaw);
  const routes = readRoutes(routesRaw, layout);
  const catalogue = fixture();
  return {layout, routes, report: evaluateSpatial(layout, routes, catalogue)};
}

test('坐标约定：面向北时右手为东，转身 180° 后右手为西', () => {
  a.equal(normalizeAngle(90 + 180), -90);
  const atOld = relativeFrame({x: 1.2, y: 0}, {x: 0, y: -2.8}, 90);
  a.ok(Math.abs(atOld.right - 1.2) < 1e-9);
  a.ok(Math.abs(atOld.forward - 2.8) < 1e-9);
  a.ok(Math.abs(atOld.phi - 23.199) < 0.01);
  const afterTurn = relativeFrame({x: -1.2, y: 0}, {x: 0, y: -2.8}, 270);
  a.ok(afterTurn.right > 1.1, '转身后西位落在右手分量正侧');
  a.ok(afterTurn.phi > 150 && afterTurn.phi < 160);
  const selection = selectDirection(
    [
      {slot: {id: 'a'} as never, workId: 'w1', phi: 23, forward: 2.8, right: 1.2, distance: 3, sector: 'front-right', matches: false, matchReason: ''},
      {slot: {id: 'b'} as never, workId: 'w2', phi: -23, forward: 2.8, right: -1.2, distance: 3, sector: 'front-left', matches: false, matchReason: ''},
    ],
    'right', 2, 170,
  );
  a.equal(selection.chosen?.workId, 'w1');
});

test('两种语言的方位说法提取对象与参照系，并原样保留指示词区间', async () => {
  const {layout} = await loadFixture();
  const names = new SpatialNames(fixture().entities);
  const zh = extractScript({
    id: 't', language: 'zh', kind: 'source',
    segments: [{id: 's1', text: '它右手边是另一件《潮纹》。'}, {id: 's2', text: '请转过身去。'}],
  }, names);
  const cue = zh.segments[0].events.find(e => e.kind === 'direction') as Extract<typeof zh.segments[0]['events'][number], {kind: 'direction'}>;
  a.equal(cue.quote, '它右手边');
  a.equal(zh.segments[0].input.text.slice(cue.start, cue.end), cue.quote);
  a.equal(cue.direction, 'right');
  a.equal(cue.frame.type, 'work');
  a.equal(cue.frame.possessorQuote, '它');
  a.equal(cue.targetName?.quote, '潮纹');
  a.deepEqual(cue.targetName?.candidates, ['tide-work', 'tide-work-2']);
  const turn = zh.segments[1].events.find(e => e.kind === 'action') as Extract<typeof zh.segments[1]['events'][number], {kind: 'action'}>;
  a.equal(turn.action, 'turn-about');
  a.equal(turn.quote, '转过身去');
  a.equal(turn.angleDelta, 180);

  const fr = extractScript({
    id: 'f', language: 'fr', kind: 'translation',
    segments: [{id: 'f1', text: 'Tournez-vous ; à votre droite se trouve «Marée».'}],
  }, names);
  const events = fr.segments[0].events;
  a.equal(events[0].kind, 'action');
  a.equal((events[0] as {quote: string}).quote, 'Tournez-vous');
  const frCue = events[1] as Extract<typeof events[number], {kind: 'direction'}>;
  a.equal(frCue.quote, 'à votre droite');
  a.equal(fr.segments[0].input.text.slice(frCue.start, frCue.end), frCue.quote);
  a.equal(frCue.frame.type, 'viewer');
  a.equal(frCue.targetName?.candidates.length, 2);

  const sa = extractScript({
    id: 'g', language: 'fr', kind: 'probe',
    segments: [{id: 'g1', text: 'À sa droite se trouve l’autre «Marée».'}],
  }, names);
  const saCue = sa.segments[0].events.find(e => e.kind === 'direction') as Extract<typeof sa.segments[0]['events'][number], {kind: 'direction'}>;
  a.equal(saCue.quote, 'À sa droite');
  a.equal(saCue.frame.type, 'work');
  a.equal(saCue.frame.possessorQuote, 'sa');
  void layout;
});

test('相反朝向对照：同一句“右边是《潮纹》”在两个站位抵达两件同名作品', async () => {
  const {report} = await loadFixture();
  const opp = report.contrasts.find(c => c.id === 'CC-OPP')!;
  const zhRows = opp.rows.filter(r => r.language === 'zh' && r.quote === '右边');
  a.deepEqual(zhRows.map(r => [r.stanceId, r.chosenWorkId, r.chosenSlotId]), [
    ['st-old', 'tide-work', 'slot-east'],
    ['st-north', 'tide-work-2', 'slot-west'],
  ]);
  const frRows = opp.rows.filter(r => r.language === 'fr');
  a.deepEqual(frRows.map(r => [r.stanceId, r.chosenWorkId]), [
    ['st-old', 'tide-work'],
    ['st-north', 'tide-work-2'],
  ]);
  const oldPoint = report.startPoints.find(s => s.id === 'old-entrance')!;
  const northPoint = report.startPoints.find(s => s.id === 'north-start')!;
  a.deepEqual(oldPoint.endpointWorks, ['tide-work']);
  a.deepEqual(northPoint.endpointWorks, ['tide-work-2']);
  a.equal(oldPoint.verdict, 'aligned');
  a.equal(northPoint.verdict, 'aligned');
  a.ok(oldPoint.catalogueCheck && !('skipped' in oldPoint.catalogueCheck));
  if (oldPoint.catalogueCheck && !('skipped' in oldPoint.catalogueCheck)) {
    a.deepEqual(oldPoint.catalogueCheck.map(c => c.id).sort(), ['f4', 'f5', 'z4', 'z5']);
    a.ok(oldPoint.catalogueCheck.every(c => c.required));
  }
  a.equal(northPoint.qualification.releaseEligible, false);
});

test('作品自身参照对照：它/sa 右手边相对观众右方发生帧翻转', async () => {
  const {report} = await loadFixture();
  for (const id of ['CC-ART-ZH', 'CC-ART-FR']) {
    const cr = report.contrasts.find(c => c.id === id)!;
    const baseline = cr.rows[0];
    const artwork = cr.rows[1];
    a.equal(baseline.chosenWorkId, 'tide-work');
    a.equal(artwork.chosenWorkId, 'tide-work-2');
    a.equal(artwork.chosenSlotId, 'slot-west');
    a.equal(artwork.phi, 90);
  }
  // 没有锚定到具体哪一件《潮纹》时，代词参照必须并列两种可能关系，不得默认
  const artZh = report.extraction.find(s => s.id === 'MS-ART-ZH')!;
  a.equal(artZh.runs[0].status, 'undetermined');
  a.deepEqual(artZh.runs[0].candidateEndpoints.map(e => e.workId).sort(), ['tide-work', 'tide-work-2']);
});

test('跨段转身对照：完整动作经过一致，遗漏转身的法文合段改变终点作品', async () => {
  const {report} = await loadFixture();
  const ok = report.comparisons.find(c => c.id === 'C-TURN-OK')!;
  const bad = report.comparisons.find(c => c.id === 'C-TURN-DRAFT')!;
  a.equal(ok.endpointMatch, true);
  a.deepEqual(ok.zhEndpoints.map(e => e.workId), ['tide-work-2']);
  a.deepEqual(ok.frEndpoints.map(e => e.workId), ['tide-work-2']);
  a.equal(ok.groups[0].sameDestination, true);

  a.equal(bad.endpointMatch, false);
  a.deepEqual(bad.zhEndpoints.map(e => e.workId), ['tide-work-2']);
  a.deepEqual(bad.frEndpoints.map(e => e.workId), ['tide-work']);
  a.equal(bad.groups[0].sameDestination, false);
  a.match(bad.mismatch?.reason ?? '', /tide-work-2.*tide-work/);

  const turn = report.contrasts.find(c => c.id === 'CC-TURN')!;
  a.deepEqual(turn.rows.map(r => r.chosenWorkId), ['tide-work', 'tide-work-2', 'tide-work']);

  a.ok(report.answer);
  a.equal(report.answer!.comparisonId, 'C-TURN-DRAFT');
  a.equal(report.answer!.culpritScriptId, 'MS-TURN-FR-DRAFT');
  a.equal(report.answer!.culpritSegmentRawId, 'ufd-1');
  a.equal(report.answer!.intendedWorkId, 'tide-work-2');
  a.equal(report.answer!.translatedWorkId, 'tide-work');
  a.match(report.answer!.mechanism, /转身/);
  a.equal(report.release.spatialVerdict, 'hold');
  a.ok(report.release.blocked.includes('comparison:C-TURN-DRAFT'));
});

test('站位缺失时给出候选关系并阻止放行', async () => {
  const {report} = await loadFixture();
  const candidate = report.startPoints.find(s => s.id === 'candidate-unpositioned')!;
  a.equal(candidate.verdict, 'undetermined');
  a.deepEqual(candidate.endpointWorks, ['tide-work', 'tide-work-2']);
  const ambig = report.extraction.find(s => s.id === 'MS-AMBIG-ZH')!;
  a.equal(ambig.runs.length, 2);
  a.deepEqual(ambig.runs.map(r => [r.initialStanceId, r.endpoint?.workId]), [
    ['st-old', 'tide-work'],
    ['st-north', 'tide-work-2'],
  ]);
  a.ok(report.findings.some(f => f.code === 'stance-undetermined' && f.severity === 'block'));
  a.ok(report.release.blocked.includes('start-point:candidate-unpositioned'));
});

test('配置引用未知站位或未知段时拒绝读取', async () => {
  const layoutRaw = JSON.parse(await readFile(new URL('layout.json', examples), 'utf8'));
  const routesRaw = JSON.parse(await readFile(new URL('routes.json', examples), 'utf8'));
  const layout = readLayout(layoutRaw);
  const mutated = structuredClone(routesRaw);
  mutated.scripts[0].initialStanceId = 'st-nowhere';
  a.throws(() => readRoutes(mutated, layout), /未知初始站位/);
  const badGroup = structuredClone(routesRaw);
  badGroup.comparisons[0].groups[0].zh = ['zo-999'];
  a.throws(() => readRoutes(badGroup, layout), /不存在的段/);
  const badCatalogueRef = structuredClone(routesRaw);
  badCatalogueRef.startPoints[0].qualification.catalogueRefs[0].passageIds = ['z999'];
  const routes = readRoutes(badCatalogueRef, layout);
  a.throws(() => evaluateSpatial(layout, routes, fixture()), /不存在的段：zh\/z999/);
});

test('CLI route 入口写出报告并给出同一条肇事翻译', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'spatial-accept-'));
  try {
    const layoutPath = join(directory, 'layout.json');
    const routesPath = join(directory, 'routes.json');
    const cataloguePath = join(directory, 'catalogue.json');
    const reportPath = join(directory, 'report.json');
    await writeFile(layoutPath, await readFile(new URL('layout.json', examples)));
    await writeFile(routesPath, await readFile(new URL('routes.json', examples)));
    await writeFile(cataloguePath, await readFile(new URL('../catalogue.json', examples)));
    const cli = fileURLToPath(new URL('../src/cli.js', import.meta.url));
    const result = spawnSync(process.execPath,
      [cli, 'route', layoutPath, routesPath, reportPath, cataloguePath],
      {encoding: 'utf8', timeout: 15000});
    a.equal(result.status, 0, result.stderr || result.stdout);
    const summary = JSON.parse(result.stdout);
    a.equal(summary.answer.culpritSegment, 'ufd-1');
    a.equal(summary.answer.intendedWork, 'tide-work-2');
    a.equal(summary.answer.translatedWork, 'tide-work');
    const report = JSON.parse(await readFile(reportPath, 'utf8')) as SpatialReport;
    a.equal(report.schema, 'spatial-route-check/v1');
    a.match(report.reportHash, /^[a-f0-9]{64}$/);
  } finally {
    await rm(directory, {recursive: true, force: true});
  }
});
