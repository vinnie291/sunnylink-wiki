'use client';

import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from 'lucide-react';
import TranslatedText from '@/components/TranslatedText';
import { useTextTranslation } from '@/lib/i18n';
import { resolveModelMetadata, telemetryProfileFromPhysics, type ModelTelemetryProfile } from '@/lib/modelMetadata';
import type { ModelVoteSummary } from '@/lib/modelVotes';
import { ALL_MODEL_PROFILES, withModelVotes } from '@/lib/new-sim/modelProfiles';
import {
    LANE_WIDTH_M,
    TRAJECTORY_SCENARIOS,
    buildTrajectoryRun,
    type ExecutionKind,
    type ModelV2ReplaySnapshot,
    type TrajectoryScenario,
} from '@/lib/trajectory';
import replayData from '@/data/model_replays.json';
import { detectSpeedUnit, toDisplaySpeed, type SpeedUnit } from '@/lib/new-sim/units';

type ControllerView = 'plan' | 'highTorque' | 'torqueLimited' | 'compare';

const SCENARIOS = Object.keys(TRAJECTORY_SCENARIOS) as TrajectoryScenario[];

const CONTROLLERS: { id: ControllerView; label: string; hint: string }[] = [
    { id: 'plan', label: 'Ideal plan', hint: 'The exact path the neural network requests.' },
    { id: 'highTorque', label: 'High-torque / angle', hint: 'High-authority racks or tuned NNLC track the plan closely.' },
    { id: 'torqueLimited', label: 'Torque-limited EPS', hint: 'Steering rate / torque saturation: late turn-in causes a wide exit and understeer.' },
    { id: 'compare', label: 'Compare all', hint: 'Plan and both execution paths together.' },
];

// Lateral axis is modestly exaggerated relative to forward distance so small lane
// offsets and understeer remain readable while keeping vehicle proportions realistic.
const VIEW_W = 320;
const VIEW_H = 340;
const PX_PER_M_X = 10.5;
const PX_PER_M_Y = 5.6;
const CAR_Y = 266;
const AHEAD_M = 52;
const BEHIND_M = 14;
const DASH_PERIOD_M = 12;
const DASH_LEN_M = 4.2;
const POST_PERIOD_M = 18;

const COLORS = { plan: '#22d3ee', planAlt: '#4ade80', high: '#f8fafc', limited: '#f59e0b' };

function clamp(n: number, lo: number, hi: number): number {
    return Math.min(hi, Math.max(lo, n));
}

function steerWheelDeg(fn: (s: number) => number, s: number): number {
    const curvature = (fn(s + 2.5) - 2 * fn(s) + fn(s - 2.5)) / 6.25;
    return clamp(curvature * 1100, -26, 26);
}

type ReplayTable = Record<string, Partial<Record<TrajectoryScenario, ModelV2ReplaySnapshot>>>;
const REPLAYS = replayData as unknown as ReplayTable;

function accelColor(a: number) {
    return a < 0 ? '#f87171' : '#4ade80';
}

export default function ModelTrajectoryVisualizer({ modelName, votes }: { modelName: string; votes?: ModelVoteSummary }) {
    const tx = useTextTranslation();
    const gradId = useId().replace(/:/g, '');
    const meta = useMemo(() => resolveModelMetadata(modelName), [modelName]);
    const profile: ModelTelemetryProfile = useMemo(() => {
        if (!votes) return meta.telemetryProfile;
        const baseSim = ALL_MODEL_PROFILES.find(p => p.name === modelName);
        if (!baseSim) return meta.telemetryProfile;
        const votedSim = withModelVotes(baseSim, votes);
        if (votedSim === baseSim) return meta.telemetryProfile;
        return {
            ...telemetryProfileFromPhysics(votedSim, votedSim.tags),
            ...(meta.explicitTelemetryOverrides ?? {}),
        } as ModelTelemetryProfile;
    }, [meta, modelName, votes]);
    const estimated = meta.inferredFields.includes('telemetryProfile');

    const [scenario, setScenario] = useState<TrajectoryScenario>('scurve');
    const [controller, setController] = useState<ControllerView>('compare');
    const [useReplay, setUseReplay] = useState(true);
    const [playing, setPlaying] = useState(true);
    const [unit, setUnit] = useState<SpeedUnit>('mph');
    const [currentTime, setCurrentTime] = useState(0);

    const replay = REPLAYS[meta.id]?.[scenario];
    const run = useMemo(
        () => buildTrajectoryRun(scenario, profile, useReplay ? replay : undefined),
        [scenario, profile, replay, useReplay],
    );

    const timeRef = useRef(0);
    const playingRef = useRef(playing);
    useEffect(() => { playingRef.current = playing; }, [playing]);
    const runRef = useRef(run);
    useEffect(() => {
        runRef.current = run;
        timeRef.current = 0;
    }, [run]);

    const [prevRun, setPrevRun] = useState(run);
    if (run !== prevRun) {
        setPrevRun(run);
        setCurrentTime(0);
    }

    useEffect(() => {
        const media = window.matchMedia('(prefers-reduced-motion: reduce)');
        const init = requestAnimationFrame(() => {
            setUnit(detectSpeedUnit());
            if (media.matches) {
                setPlaying(false);
                const t = runRef.current.duration * 0.42;
                timeRef.current = t;
                setCurrentTime(t);
            }
        });
        const onChange = () => { if (media.matches) setPlaying(false); };
        media.addEventListener('change', onChange);
        return () => { cancelAnimationFrame(init); media.removeEventListener('change', onChange); };
    }, []);

    useEffect(() => {
        let raf = 0, last = 0, lastPaint = 0;
        const tick = (now: number) => {
            raf = requestAnimationFrame(tick);
            if (document.hidden) { last = 0; return; }
            const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
            last = now;
            if (playingRef.current) {
                const r = runRef.current;
                timeRef.current += dt;
                if (timeRef.current >= r.duration) timeRef.current = 0;
                if (now - lastPaint >= 33) {
                    lastPaint = now;
                    setCurrentTime(timeRef.current);
                }
            }
        };
        raf = requestAnimationFrame(tick);
        return () => cancelAnimationFrame(raf);
    }, []);

    const restart = useCallback(() => {
        timeRef.current = 0;
        setCurrentTime(0);
    }, []);

    // ── Current frame ─────────────────────────────────────────────────────
    const idx = Math.min(run.samples.length - 1, Math.max(0, Math.floor(currentTime / run.dt)));
    const cur = run.samples[idx];

    const egoKind: ExecutionKind | 'plan' = controller === 'plan' ? 'plan'
        : controller === 'highTorque' ? 'highTorque'
        : 'torqueLimited';
    const egoX = egoKind === 'plan' ? cur.plan : cur[egoKind];
    const egoVisualX = controller === 'compare' ? cur.torqueLimited : egoX;

    // Keep the road laterally steady in world space so the car visibly steers
    // through curves instead of holding the car static while swerving the road.
    // Only pan gently if an imported replay travels unusually far laterally.
    const camX = Math.abs(egoVisualX) > 6.5
        ? Math.sign(egoVisualX) * (Math.abs(egoVisualX) - 6.5)
        : 0;
    const px = (x: number) => VIEW_W / 2 + (x - camX) * PX_PER_M_X;
    const py = (s: number) => CAR_Y - (s - cur.s) * PX_PER_M_Y;

    const sampleS: number[] = [];
    for (let u = -BEHIND_M; u <= AHEAD_M; u += 2) sampleS.push(cur.s + u);
    const poly = (fn: (s: number) => number) => sampleS.map(s => `${px(fn(s)).toFixed(1)},${py(s).toFixed(1)}`).join(' ');
    const offsetLine = (off: number) => poly(s => run.roadAt(s) + off);
    const aheadS = sampleS.filter(s => s >= cur.s - 0.5);
    const aheadPoly = (fn: (s: number) => number) => aheadS.map(s => `${px(fn(s)).toFixed(1)},${py(s).toFixed(1)}`).join(' ');

    const egoPathAt = (s: number) =>
        controller === 'plan' ? run.planAt(s)
        : controller === 'highTorque' ? run.execAt('highTorque', s)
        : run.execAt('torqueLimited', s);

    const visualHeadingDeg = (fn: (s: number) => number, s: number) => {
        const dx = px(fn(s + 1.5)) - px(fn(s - 1.5));
        const dy = 3 * PX_PER_M_Y;
        return Math.max(-28, Math.min(28, (Math.atan2(dx, dy) * 180) / Math.PI));
    };

    // Keep sleek automotive aspect ratio (~1:1.65) inside the 39px lane,
    // with front bumper anchored at exact longitudinal `frontY` (`CAR_Y` / `py(cur.lead)`).
    const carW = 15.2;
    const carH = 25.2;
    const renderTopDownCar = (
        centerX: number,
        frontY: number,
        angleDeg: number,
        bodyFill: string,
        bodyStroke: string,
        isBraking: boolean,
        steerDeg = 0,
        isEgo = false,
    ) => {
        const halfW = carW / 2;
        const midY = frontY + carH / 2;
        return (
            <g transform={`translate(${centerX.toFixed(2)} ${midY.toFixed(2)}) rotate(${angleDeg.toFixed(2)}) translate(0 ${(-carH / 2).toFixed(2)})`}>
                {/* Headlight beam cones */}
                <polygon
                    points={`${(-halfW + 1.8).toFixed(1)},0.4 ${(-halfW - 6).toFixed(1)},-34 ${(halfW + 6).toFixed(1)},-34 ${(halfW - 1.8).toFixed(1)},0.4`}
                    fill={`url(#${gradId}-${isEgo ? 'ego' : 'lead'}-headlight)`}
                />
                {/* Contact shadow */}
                <ellipse cx="0" cy={carH * 0.52} rx={halfW + 1.8} ry={carH * 0.54} fill="#050b12" opacity="0.48" />
                {/* Four wheels (front wheels pivot with steering angle) */}
                <g transform={`translate(${(-halfW + 0.3).toFixed(1)} ${(carH * 0.25).toFixed(1)}) rotate(${steerDeg.toFixed(1)})`}>
                    <rect x="-1.1" y={-carH * 0.11} width="2.2" height={carH * 0.22} rx="0.9" fill="#0f172a" />
                </g>
                <g transform={`translate(${(halfW - 0.3).toFixed(1)} ${(carH * 0.25).toFixed(1)}) rotate(${steerDeg.toFixed(1)})`}>
                    <rect x="-1.1" y={-carH * 0.11} width="2.2" height={carH * 0.22} rx="0.9" fill="#0f172a" />
                </g>
                <rect x={-halfW - 0.8} y={carH * 0.66} width="2.2" height={carH * 0.22} rx="0.9" fill="#0f172a" />
                <rect x={halfW - 1.4} y={carH * 0.66} width="2.2" height={carH * 0.22} rx="0.9" fill="#0f172a" />
                {/* Sculpted body shell */}
                <path
                    d={`M${(-halfW + 2.2).toFixed(1)},0.4 Q0,-0.4 ${(halfW - 2.2).toFixed(1)},0.4 L${halfW.toFixed(1)},3.4 V${(carH - 2.6).toFixed(1)} Q${halfW.toFixed(1)},${carH.toFixed(1)} ${(halfW - 2.4).toFixed(1)},${carH.toFixed(1)} H${(-halfW + 2.4).toFixed(1)} Q${(-halfW).toFixed(1)},${carH.toFixed(1)} ${(-halfW).toFixed(1)},${(carH - 2.6).toFixed(1)} V3.4 Z`}
                    fill={bodyFill}
                    stroke={bodyStroke}
                    strokeWidth="1"
                />
                {/* Side mirrors */}
                <path d={`M${(-halfW).toFixed(1)},${(carH * 0.30).toFixed(1)} l-2.1,0.7 l0.4,1.3 l1.7,-0.3 Z M${halfW.toFixed(1)},${(carH * 0.30).toFixed(1)} l2.1,0.7 l-0.4,1.3 l-1.7,-0.3 Z`} fill={bodyFill} stroke={bodyStroke} strokeWidth="0.6" />
                {/* Windshield, roof & rear glass */}
                <path d={`M${(-halfW + 2.4).toFixed(1)},${(carH * 0.26).toFixed(1)} Q0,${(carH * 0.21).toFixed(1)} ${(halfW - 2.4).toFixed(1)},${(carH * 0.26).toFixed(1)} L${(halfW - 3.3).toFixed(1)},${(carH * 0.43).toFixed(1)} H${(-halfW + 3.3).toFixed(1)} Z`} fill="#132636" />
                <rect x={-halfW + 3.3} y={carH * 0.43} width={(halfW - 3.3) * 2} height={carH * 0.27} rx="1.2" fill={bodyFill} opacity="0.92" />
                <path d={`M${(-halfW + 3.3).toFixed(1)},${(carH * 0.70).toFixed(1)} H${(halfW - 3.3).toFixed(1)} L${(halfW - 2.5).toFixed(1)},${(carH * 0.84).toFixed(1)} H${(-halfW + 2.5).toFixed(1)} Z`} fill="#132636" />
                {/* Headlights */}
                <rect x={-halfW + 1.8} y="0.6" width="3.8" height="1.4" rx="0.7" fill="#fef9c3" />
                <rect x={halfW - 5.6} y="0.6" width="3.8" height="1.4" rx="0.7" fill="#fef9c3" />
                {/* Taillights / Brake glow */}
                {isBraking && <ellipse cx="0" cy={carH + 0.5} rx={halfW + 1.2} ry="3.4" fill="#ef4444" opacity="0.35" />}
                <rect x={-halfW + 1.6} y={carH - 1.7} width="4.4" height="1.5" rx="0.7" fill={isBraking ? '#ff3b3f' : '#991b1b'} />
                <rect x={halfW - 6.0} y={carH - 1.7} width="4.4" height="1.5" rx="0.7" fill={isBraking ? '#ff3b3f' : '#991b1b'} />
                {isBraking && <rect x="-3.4" y={carH - 3.3} width="6.8" height="1.0" rx="0.5" fill="#ff5252" />}
            </g>
        );
    };

    const showHigh = controller === 'highTorque' || controller === 'compare';
    const showLimited = controller === 'torqueLimited' || controller === 'compare';

    const edge = LANE_WIDTH_M * 1.5;
    const roadPoly = `${poly(s => run.roadAt(s) - edge - 0.4)} ${[...sampleS].reverse().map(s => `${px(run.roadAt(s) + edge + 0.4).toFixed(1)},${py(s).toFixed(1)}`).join(' ')}`;

    // World-anchored dashed lane dividers & roadside distance markers so speed,
    // deceleration, and stopping are physically legible on every frame.
    const laneDashes: { left: string; right: string }[] = [];
    const firstDashS = Math.floor((cur.s - BEHIND_M) / DASH_PERIOD_M) * DASH_PERIOD_M;
    for (let ds = firstDashS; ds <= cur.s + AHEAD_M; ds += DASH_PERIOD_M) {
        const dashPts = (off: number) =>
            [ds, ds + DASH_LEN_M * 0.5, ds + DASH_LEN_M]
                .map(s => `${px(run.roadAt(s) + off).toFixed(1)},${py(s).toFixed(1)}`)
                .join(' ');
        laneDashes.push({
            left: dashPts(-LANE_WIDTH_M / 2),
            right: dashPts(LANE_WIDTH_M / 2),
        });
    }

    const roadMarkers: { lx: number; rx: number; y: number }[] = [];
    const firstPostS = Math.floor((cur.s - BEHIND_M) / POST_PERIOD_M) * POST_PERIOD_M;
    for (let ps = firstPostS; ps <= cur.s + AHEAD_M; ps += POST_PERIOD_M) {
        const cxRoad = run.roadAt(ps);
        roadMarkers.push({
            lx: px(cxRoad - edge - 1.7),
            rx: px(cxRoad + edge + 1.7),
            y: py(ps),
        });
    }

    const egoSteerDeg = steerWheelDeg(egoPathAt, cur.s);
    const leadBraking = run.scenario === 'highway' ? cur.t >= 3 && cur.t < 6.2 : false;

    const speedDisplay = Math.round(toDisplaySpeed(cur.v / 0.44704, unit));
    const accelPct = Math.min(1, Math.abs(cur.a) / 3);

    const longLabel = run.longitudinalStyle === 'early'
        ? 'Early, gentle deceleration'
        : run.longitudinalStyle === 'late' ? 'Late, firm braking' : 'Standard braking';
    const creepNote = run.scenario === 'intersection' && run.stopOvershoot > 0.3
        ? `Creeps ≈${run.stopOvershoot.toFixed(1)} m past the stop line`
        : run.scenario === 'intersection' ? 'Holds at the stop line' : '';

    // Sparkline of desiredAcceleration over the whole run.
    const SW = 320, SH = 54;
    const step = Math.max(1, Math.floor(run.samples.length / 160));
    const spark = run.samples.filter((_, i) => i % step === 0)
        .map(s => `${((s.t / run.duration) * SW).toFixed(1)},${(SH / 2 - (Math.max(-3.5, Math.min(3.5, s.a)) / 3.5) * (SH / 2 - 3)).toFixed(1)}`).join(' ');

    const btn = 'inline-flex h-7 min-w-7 items-center justify-center rounded-md text-slate-300 hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-cyan-300';

    const radioKeys = <T extends string>(list: T[], current: T, set: (v: T) => void) => (e: React.KeyboardEvent<HTMLButtonElement>) => {
        const i = list.indexOf(current);
        const next = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? (i + 1) % list.length
            : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? (i + list.length - 1) % list.length : -1;
        if (next < 0) return;
        e.preventDefault();
        set(list[next]);
        (e.currentTarget.parentElement?.querySelectorAll('button')[next] as HTMLButtonElement | undefined)?.focus();
    };

    return (
        <div className="force-dark overflow-hidden rounded-2xl border border-slate-700/60 bg-slate-950 text-slate-200">
            {/* Scenario presets */}
            <div className="border-b border-white/10 p-3">
                <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="text-[10px] font-bold uppercase tracking-widest text-slate-300">
                        <TranslatedText text="Trajectory & controller" />
                    </span>
                    <div className="flex gap-0.5">
                        <button type="button" className={btn} aria-label={tx(playing ? 'Pause trajectory animation' : 'Play trajectory animation')} onClick={() => setPlaying(p => !p)}>
                            {playing ? <Pause size={13} /> : <Play size={13} />}
                        </button>
                        <button type="button" className={btn} aria-label={tx('Restart trajectory animation')} onClick={restart}>
                            <RotateCcw size={13} />
                        </button>
                    </div>
                </div>
                <div role="radiogroup" aria-label={tx('Scenario preset')} className="grid grid-cols-3 gap-0.5 rounded-full bg-slate-800/80 p-0.5 ring-1 ring-white/10">
                    {SCENARIOS.map(id => (
                        <button
                            key={id}
                            type="button"
                            role="radio"
                            aria-checked={scenario === id}
                            tabIndex={scenario === id ? 0 : -1}
                            onClick={() => setScenario(id)}
                            onKeyDown={radioKeys(SCENARIOS, scenario, setScenario)}
                            title={tx(TRAJECTORY_SCENARIOS[id].blurb)}
                            className={`h-7 truncate rounded-full px-1.5 text-[10px] transition-colors focus-visible:outline-2 focus-visible:outline-cyan-300 ${scenario === id ? 'bg-cyan-400/20 text-cyan-100' : 'text-slate-400 hover:text-white'}`}
                        >
                            <TranslatedText text={TRAJECTORY_SCENARIOS[id].label} />
                        </button>
                    ))}
                </div>
                <p className="mt-1.5 text-[10px] text-slate-400"><TranslatedText text={TRAJECTORY_SCENARIOS[scenario].blurb} /></p>
            </div>

            {/* Top-down 3-lane view */}
            <div className="relative bg-slate-900">
                <svg
                    viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
                    className="block h-auto w-full"
                    role="img"
                    aria-label={tx(`${modelName}: ${TRAJECTORY_SCENARIOS[scenario].label} trajectory, viewed from above. Lateral bias ${profile.lateralBias.toFixed(2)}, turn-in timing ${profile.turnInTiming.toFixed(2)}.`)}
                >
                    <defs>
                        <linearGradient id={`${gradId}-traj-plan`} x1="0" y1="1" x2="0" y2="0">
                            <stop offset="0" stopColor={COLORS.planAlt} />
                            <stop offset="1" stopColor={COLORS.plan} />
                        </linearGradient>
                        <linearGradient id={`${gradId}-ego-headlight`} x1="0" y1="1" x2="0" y2="0">
                            <stop offset="0" stopColor="#bae6fd" stopOpacity="0.24" />
                            <stop offset="1" stopColor="#bae6fd" stopOpacity="0" />
                        </linearGradient>
                        <linearGradient id={`${gradId}-lead-headlight`} x1="0" y1="1" x2="0" y2="0">
                            <stop offset="0" stopColor="#e2e8f0" stopOpacity="0.16" />
                            <stop offset="1" stopColor="#e2e8f0" stopOpacity="0" />
                        </linearGradient>
                    </defs>
                    <rect width={VIEW_W} height={VIEW_H} fill="#0f1b1a" />
                    {roadMarkers.map((m, i) => (
                        <g key={i} opacity="0.5">
                            <circle cx={m.lx.toFixed(1)} cy={m.y.toFixed(1)} r="2.2" fill="#334155" />
                            <circle cx={m.rx.toFixed(1)} cy={m.y.toFixed(1)} r="2.2" fill="#334155" />
                        </g>
                    ))}
                    <polygon points={roadPoly} fill="#25303d" />
                    <polyline points={offsetLine(-edge)} fill="none" stroke="#e2e8f0" strokeOpacity=".78" strokeWidth="1.6" />
                    <polyline points={offsetLine(edge)} fill="none" stroke="#e2e8f0" strokeOpacity=".78" strokeWidth="1.6" />
                    {laneDashes.map((dash, i) => (
                        <g key={i}>
                            <polyline points={dash.left} fill="none" stroke="#cbd5e1" strokeOpacity=".65" strokeWidth="1.5" strokeLinecap="round" />
                            <polyline points={dash.right} fill="none" stroke="#cbd5e1" strokeOpacity=".65" strokeWidth="1.5" strokeLinecap="round" />
                        </g>
                    ))}

                    {run.stopLineS !== undefined && py(run.stopLineS) > -10 && py(run.stopLineS) < VIEW_H && (
                        <g>
                            <line
                                x1={px(run.roadAt(run.stopLineS) - LANE_WIDTH_M / 2)} x2={px(run.roadAt(run.stopLineS) + LANE_WIDTH_M / 2)}
                                y1={py(run.stopLineS)} y2={py(run.stopLineS)} stroke="#f8fafc" strokeWidth="4"
                            />
                            {renderTopDownCar(
                                px(run.roadAt(run.stopLineS + 11.2)),
                                py(run.stopLineS + 13.5),
                                visualHeadingDeg(run.roadAt, run.stopLineS + 11.2),
                                '#64748b',
                                '#cbd5e1',
                                true,
                            )}
                        </g>
                    )}
                    {cur.lead !== undefined && renderTopDownCar(
                        px(run.roadAt(cur.lead - 2.25)),
                        py(cur.lead),
                        visualHeadingDeg(run.roadAt, cur.lead - 2.25),
                        '#94a3b8',
                        '#e2e8f0',
                        leadBraking,
                    )}

                    {/* Ideal plan — green/cyan spline */}
                    <polyline points={aheadPoly(run.planAt)} fill="none" stroke={`url(#${gradId}-traj-plan)`} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" strokeOpacity=".8" />
                    {showHigh && (
                        <polyline points={poly(s => run.execAt('highTorque', s))} fill="none" stroke={COLORS.high} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                    )}
                    {showLimited && (
                        <polyline points={poly(s => run.execAt('torqueLimited', s))} fill="none" stroke={COLORS.limited} strokeWidth="2.4" strokeDasharray="6 4" strokeLinecap="round" strokeLinejoin="round" />
                    )}

                    {/* Ego vehicle (front bumper aligned at cur.s / CAR_Y so stop-line holds and 4.5m lead gaps match exact physical positions) */}
                    {renderTopDownCar(
                        px(egoVisualX),
                        CAR_Y,
                        visualHeadingDeg(egoPathAt, cur.s),
                        '#38bdf8',
                        '#e0f2fe',
                        cur.a < -0.2 || cur.v < 0.2,
                        egoSteerDeg,
                        true,
                    )}
                </svg>
                <div className="pointer-events-none absolute left-2 top-2 rounded bg-black/50 px-1.5 py-0.5 text-[9px] uppercase tracking-wider text-slate-300">
                    {run.fromReplay ? <TranslatedText text="modelV2 replay" /> : <TranslatedText text="Simulated · lateral axis exaggerated" />}
                </div>
                <div className="pointer-events-none absolute right-2 top-2 text-right tabular-nums">
                    <span className="text-2xl font-semibold text-white">{speedDisplay}</span>
                    <span className="ml-1 text-[10px] text-slate-300">{unit}</span>
                </div>
            </div>

            {/* Controller toggle + legend */}
            <div className="space-y-2 border-t border-white/10 p-3">
                <div role="radiogroup" aria-label={tx('Chassis and controller simulation')} className="grid grid-cols-2 gap-1">
                    {CONTROLLERS.map(c => (
                        <button
                            key={c.id}
                            type="button"
                            role="radio"
                            aria-checked={controller === c.id}
                            tabIndex={controller === c.id ? 0 : -1}
                            onClick={() => setController(c.id)}
                            onKeyDown={radioKeys(CONTROLLERS.map(x => x.id), controller, setController)}
                            title={tx(c.hint)}
                            className={`rounded-lg border px-2 py-1.5 text-[10px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-cyan-300 ${
                                controller === c.id ? 'border-cyan-400/50 bg-cyan-400/15 text-cyan-100' : 'border-slate-700/60 bg-slate-800/50 text-slate-300 hover:text-white'
                            }`}
                        >
                            <TranslatedText text={c.label} />
                        </button>
                    ))}
                </div>
                <ul className="flex flex-wrap gap-x-3 gap-y-1 text-[10px] text-slate-400">
                    <li className="flex items-center gap-1.5"><span className="h-1 w-5 rounded" style={{ background: `linear-gradient(90deg, ${COLORS.planAlt}, ${COLORS.plan})` }} /><TranslatedText text="Ideal model plan" /></li>
                    <li className="flex items-center gap-1.5"><span className="h-0.5 w-5" style={{ background: COLORS.high }} /><TranslatedText text="High-torque / angle (solid)" /></li>
                    <li className="flex items-center gap-1.5"><span className="h-0 w-5 border-t-2 border-dashed" style={{ borderColor: COLORS.limited }} /><TranslatedText text="Torque-limited EPS (dashed)" /></li>
                </ul>
                {scenario === 'scurve' && showLimited && (
                    <p className="text-[10px] text-amber-300/90">
                        <TranslatedText text={`Peak deviation from the plan on a torque-limited rack: ${run.maxTrackingError.toFixed(1)} m.`} />
                    </p>
                )}
                {replay && (
                    <label className="flex items-center gap-2 text-[10px] text-slate-300">
                        <input type="checkbox" checked={useReplay} onChange={e => setUseReplay(e.target.checked)} className="accent-cyan-400" />
                        <TranslatedText text={replay.label ?? 'Use recorded modelV2 replay snapshot'} />
                    </label>
                )}
            </div>

            {/* Longitudinal acceleration / braking indicator */}
            <div className="space-y-2 border-t border-white/10 p-3">
                <div className="flex items-center justify-between gap-2 text-[10px]">
                    <span className="font-bold uppercase tracking-widest text-slate-300"><TranslatedText text="Longitudinal · desiredAcceleration @ 20 Hz" /></span>
                    <span className="font-mono tabular-nums" style={{ color: accelColor(cur.a) }}>{cur.a >= 0 ? '+' : ''}{cur.a.toFixed(2)} m/s²</span>
                </div>
                <div
                    role="meter"
                    aria-label={tx('Desired acceleration')}
                    aria-valuemin={-3}
                    aria-valuemax={3}
                    aria-valuenow={Number(Math.max(-3, Math.min(3, cur.a)).toFixed(2))}
                    aria-valuetext={tx(`${cur.a < -0.1 ? 'Braking' : cur.a > 0.1 ? 'Accelerating' : 'Coasting'} ${Math.abs(cur.a).toFixed(1)} metres per second squared`)}
                    className="relative h-3 overflow-hidden rounded-full bg-slate-800"
                >
                    <div className="absolute inset-y-0 left-1/2 w-px bg-slate-500" />
                    <div
                        className="absolute inset-y-0 rounded-full transition-[width] duration-75"
                        style={{
                            background: accelColor(cur.a),
                            width: `${accelPct * 50}%`,
                            left: cur.a < 0 ? `${50 - accelPct * 50}%` : '50%',
                        }}
                    />
                </div>
                <div className="flex justify-between text-[9px] text-slate-500"><span><TranslatedText text="Brake" /></span><span><TranslatedText text="Accelerate" /></span></div>

                <svg viewBox={`0 0 ${SW} ${SH}`} className="block h-auto w-full" role="img" aria-label={tx('Desired acceleration over the scenario')}>
                    <line x1="0" x2={SW} y1={SH / 2} y2={SH / 2} stroke="#475569" strokeWidth="1" strokeDasharray="3 3" />
                    <polyline points={spark} fill="none" stroke="#94a3b8" strokeWidth="1.5" strokeLinejoin="round" />
                    <line x1={(cur.t / run.duration) * SW} x2={(cur.t / run.duration) * SW} y1="0" y2={SH} stroke="#22d3ee" strokeWidth="1.5" />
                </svg>

                <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                    <span className={`rounded-full border px-2 py-0.5 font-semibold ${
                        run.longitudinalStyle === 'late' ? 'border-rose-500/30 bg-rose-500/10 text-rose-300'
                            : run.longitudinalStyle === 'early' ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                            : 'border-slate-600/50 bg-slate-800/60 text-slate-300'
                    }`}>
                        <TranslatedText text={longLabel} />
                    </span>
                    {creepNote && (
                        <span className={`rounded-full border px-2 py-0.5 font-semibold ${run.stopOvershoot > 0.3 ? 'border-amber-500/30 bg-amber-500/10 text-amber-300' : 'border-slate-600/50 bg-slate-800/60 text-slate-300'}`}>
                            <TranslatedText text={creepNote} />
                        </span>
                    )}
                    {run.minGap !== undefined && (
                        <span className="rounded-full border border-slate-600/50 bg-slate-800/60 px-2 py-0.5 text-slate-300">
                            <TranslatedText text={`Closest gap ${Math.round(run.minGap)} m`} />
                        </span>
                    )}
                </div>
            </div>

            {/* Telemetry values driving the scene */}
            <details className="border-t border-white/10 px-3 py-2 text-[10px] text-slate-400">
                <summary className="cursor-pointer py-1 text-slate-300"><TranslatedText text="Telemetry profile driving this scene" /></summary>
                <dl className="mt-1 grid grid-cols-2 gap-x-3 gap-y-1 tabular-nums">
                    <dt><TranslatedText text="Lateral bias" /></dt><dd className="text-right text-slate-200">{profile.lateralBias.toFixed(2)}</dd>
                    <dt><TranslatedText text="Turn-in timing" /></dt><dd className="text-right text-slate-200">{profile.turnInTiming.toFixed(2)}</dd>
                    <dt><TranslatedText text="Longitudinal aggressiveness" /></dt><dd className="text-right text-slate-200">{profile.longitudinalAggressiveness.toFixed(2)}</dd>
                    <dt><TranslatedText text="Stop-line creep" /></dt><dd className="text-right text-slate-200">{profile.stopLineCreep.toFixed(2)}</dd>
                </dl>
                <p className="mt-2 leading-snug text-slate-500">
                    <TranslatedText text={estimated
                        ? 'Illustrative: values are estimated from community feedback, tags and polls — not recorded driving. Controller execution is a simplified saturation model.'
                        : 'Curated telemetry values. Controller execution is a simplified saturation model.'} />
                </p>
            </details>
        </div>
    );
}
