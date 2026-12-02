import { Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { fmtNum } from '../../utils/format';
import { MACRO_COLORS, type DayPoint } from './shared';

const tick = { fontSize: 12, fill: '#5d6962' };
const grid = '#e3e8df';

export function MacroDonut({ data }: { data: { name: string; kcal: number; grams: number; color: string }[] }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <PieChart>
        <Pie data={data} dataKey="kcal" nameKey="name" innerRadius="58%" outerRadius="86%" paddingAngle={2} stroke="#fff" strokeWidth={2} isAnimationActive animationDuration={500}>
          {data.map((d) => <Cell key={d.name} fill={d.color} />)}
        </Pie>
        <Tooltip formatter={(v, n, item) => [`${fmtNum(Number(v), 0)} kkal · ${fmtNum((item.payload as { grams: number }).grams, 1)} g`, String(n)]} />
      </PieChart>
    </ResponsiveContainer>
  );
}

export function EnergyBars({ data, target }: { data: DayPoint[]; target?: number }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
        <CartesianGrid stroke={grid} vertical={false} />
        <XAxis dataKey="label" tick={tick} tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={14} />
        <YAxis tick={tick} tickLine={false} axisLine={false} width={44} />
        <Tooltip formatter={(v) => [`${fmtNum(Number(v), 0)} kkal`, 'Energi']} cursor={{ fill: 'rgba(143,175,155,0.15)' }} />
        {target !== undefined && <ReferenceLine y={target} stroke="#94442a" strokeDasharray="4 4" label={{ value: 'target', position: 'insideTopRight', fontSize: 11, fill: '#94442a' }} />}
        <Bar dataKey="kcal" name="Energi" fill="#173f35" radius={[4, 4, 0, 0]} maxBarSize={32} isAnimationActive animationDuration={450} />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function ProteinLine({ data }: { data: DayPoint[] }) {
  return <Lines data={data} series={[{ key: 'protein', name: 'Protein (g)', color: MACRO_COLORS.protein }]} />;
}

export function MacroLines({ data }: { data: DayPoint[] }) {
  return (
    <Lines
      data={data}
      series={[
        { key: 'protein', name: 'Protein (g)', color: MACRO_COLORS.protein },
        { key: 'carbs', name: 'Karbohidrat (g)', color: MACRO_COLORS.carbs },
        { key: 'fat', name: 'Lemak (g)', color: MACRO_COLORS.fat, dash: '5 4' },
      ]}
    />
  );
}

function Lines({ data, series }: { data: DayPoint[]; series: { key: keyof DayPoint; name: string; color: string; dash?: string }[] }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <LineChart data={data} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
        <CartesianGrid stroke={grid} vertical={false} />
        <XAxis dataKey="label" tick={tick} tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={14} />
        <YAxis tick={tick} tickLine={false} axisLine={false} width={40} />
        <Tooltip formatter={(v, n) => [`${fmtNum(Number(v), 1)} g`, String(n)]} />
        {series.length > 1 && <Legend wrapperStyle={{ fontSize: 12 }} />}
        {series.map((s) => (
          <Line key={s.key} type="monotone" dataKey={s.key} name={s.name} stroke={s.color} strokeWidth={2.5} strokeDasharray={s.dash} dot={{ r: 3 }} connectNulls={false} isAnimationActive animationDuration={450} />
        ))}
      </LineChart>
    </ResponsiveContainer>
  );
}

export function MealBars({ data }: { data: { meal: string; kcal: number }[] }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} layout="vertical" margin={{ top: 4, right: 16, left: 8, bottom: 0 }}>
        <CartesianGrid stroke={grid} horizontal={false} />
        <XAxis type="number" tick={tick} tickLine={false} axisLine={false} />
        <YAxis type="category" dataKey="meal" tick={tick} tickLine={false} axisLine={false} width={96} />
        <Tooltip formatter={(v) => [`${fmtNum(Number(v), 0)} kkal`, 'Energi']} cursor={{ fill: 'rgba(143,175,155,0.15)' }} />
        <Bar dataKey="kcal" fill="#8faf9b" radius={[0, 4, 4, 0]} maxBarSize={22} isAnimationActive animationDuration={450} />
      </BarChart>
    </ResponsiveContainer>
  );
}
