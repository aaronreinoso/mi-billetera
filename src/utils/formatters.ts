import type {
  CoupleLoan,
  CoupleLoansSummary,
  LoanPaymentItem,
  LoanRecordMeta,
  RawLoanExpenseRow,
  SplitRatio,
} from '../types';

const FALLBACK_CATEGORY_COLORS = [
  '#007AFF',
  '#34C759',
  '#FF9500',
  '#AF52DE',
  '#FF2D55',
  '#5856D6',
  '#00C7BE',
  '#FF3B30',
];

/**
 * Parses a raw user numeric string into a positive finite number.
 * Supports both dot ("12.50") and comma ("12,50") decimal separators.
 * Returns null if the input is empty, NaN, <= 0, or non-finite.
 */
export function parseAmountInput(raw: string): number | null {
  if (!raw || typeof raw !== 'string') {
    return null;
  }

  const normalized = raw.trim().replace(/\s+/g, '').replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) {
    const parsedFallback = Number(normalized);
    if (!Number.isFinite(parsedFallback) || parsedFallback <= 0) {
      return null;
    }
    return Math.round(parsedFallback * 100) / 100;
  }

  const parsed = Number.parseFloat(normalized);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return null;
  }

  return Math.round(parsed * 100) / 100;
}

/**
 * Formats a numeric value as a standard currency string (e.g., "$1,250.00").
 */
export function formatCurrency(amount: number): string {
  const safeAmount = Number.isFinite(amount) ? amount : 0;
  return `$${safeAmount.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

/**
 * Parses an ISO date or 'YYYY-MM-DD' date-only string safely in local time.
 * Prevents 'YYYY-MM-DD' strings from being parsed as UTC midnight (which shifts
 * dates backward by 1 day in negative UTC offsets such as UTC-5 / UTC-3).
 */
export function parseSafeDate(isoDate: string): Date {
  const trimmed = (isoDate || '').trim();
  const dateOnlyMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (dateOnlyMatch) {
    const year = Number(dateOnlyMatch[1]);
    const monthIndex = Number(dateOnlyMatch[2]) - 1;
    const day = Number(dateOnlyMatch[3]);
    return new Date(year, monthIndex, day, 12, 0, 0, 0);
  }
  return new Date(trimmed);
}

/**
 * Formats a Date object as an ISO-8601 string with local timezone offset
 * (e.g. "2026-11-17T23:30:00.000-05:00") so late-night expenses never shift to tomorrow in UTC.
 */
export function formatLocalIsoTimestamp(date: Date = new Date()): string {
  const tzOffsetMin = -date.getTimezoneOffset();
  const sign = tzOffsetMin >= 0 ? '+' : '-';
  const pad = (n: number, len = 2) => String(Math.floor(Math.abs(n))).padStart(len, '0');
  const year = date.getFullYear();
  const month = pad(date.getMonth() + 1);
  const day = pad(date.getDate());
  const hours = pad(date.getHours());
  const minutes = pad(date.getMinutes());
  const seconds = pad(date.getSeconds());
  const millis = pad(date.getMilliseconds(), 3);
  const offsetHours = pad(Math.floor(Math.abs(tzOffsetMin) / 60));
  const offsetMinutes = pad(Math.abs(tzOffsetMin) % 60);
  return `${year}-${month}-${day}T${hours}:${minutes}:${seconds}.${millis}${sign}${offsetHours}:${offsetMinutes}`;
}

/**
 * Checks whether an ISO date string belongs to the specified month (0-11) and 4-digit year.
 */
export function isSameMonthAndYear(isoDate: string, month: number, year: number): boolean {
  if (!isoDate) {
    return false;
  }
  const date = parseSafeDate(isoDate);
  if (Number.isNaN(date.getTime())) {
    return false;
  }
  return date.getMonth() === month && date.getFullYear() === year;
}

/**
 * Formats a month and year into a capitalized Spanish label (e.g., "Noviembre 2026").
 */
export function formatMonthYearLabel(month: number, year: number): string {
  const date = new Date(year, month, 1);
  const formatted = date.toLocaleDateString('es-ES', {
    month: 'long',
    year: 'numeric',
  });
  return formatted.charAt(0).toUpperCase() + formatted.slice(1);
}

/**
 * Formats an ISO date string into a readable short Spanish date.
 */
export function formatShortDate(isoDate: string): string {
  const date = parseSafeDate(isoDate);
  if (Number.isNaN(date.getTime())) {
    return 'Fecha desconocida';
  }
  return date.toLocaleDateString('es-ES', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

/**
 * Encodes a 6-character uppercase alphanumeric code into a valid RFC 4122 UUID.
 * Ensures compatibility with both Postgres 'uuid' and 'text' columns.
 */
export function codeToGroupId(code: string): string {
  const clean = code.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (clean.length < 6) {
    throw new Error('El código de hogar debe tener al menos 6 caracteres.');
  }

  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (uuidRegex.test(code.trim())) {
    return code.trim().toLowerCase();
  }

  const six = clean.slice(0, 6);
  let hex = '';
  for (let i = 0; i < 6; i++) {
    hex += six.charCodeAt(i).toString(16).padStart(2, '0');
  }
  return `00000000-0000-4000-a000-${hex.toLowerCase()}`;
}

/**
 * Decodes a UUID or string back into the friendly 6-character household code.
 */
export function groupIdToCode(groupId: string): string {
  if (!groupId) {
    return '';
  }
  const cleanGroupId = groupId.trim().toLowerCase();
  const match = cleanGroupId.match(/^00000000-0000-4000-a000-([0-9a-f]{12})$/);
  if (match) {
    let result = '';
    for (let i = 0; i < 12; i += 2) {
      result += String.fromCharCode(parseInt(match[1].slice(i, i + 2), 16));
    }
    return result.toUpperCase();
  }

  return cleanGroupId.replace(/[^a-z0-9]/gi, '').slice(0, 6).toUpperCase();
}

/**
 * Generates a random 6-character household code (avoiding confusing chars 0/O, 1/I).
 */
export function generateRandomHouseholdCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let result = '';
  for (let i = 0; i < 6; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return result;
}
export function resolveCategoryColor(
  color: string | null | undefined,
  index = 0,
  categoryName?: string | null,
): string {
  if (color && typeof color === 'string' && color.trim().length > 0) {
    return color.trim();
  }
  if (categoryName && typeof categoryName === 'string') {
    const norm = categoryName.toLowerCase();
    if (norm.includes('super') || norm.includes('mercado') || norm.includes('alimento')) {
      return '#10B981';
    }
    if (norm.includes('comida') || norm.includes('restaurante') || norm.includes('cena') || norm.includes('cafe') || norm.includes('café')) {
      return '#F59E0B';
    }
    if (norm.includes('transporte') || norm.includes('uber') || norm.includes('auto') || norm.includes('nafta') || norm.includes('combustible')) {
      return '#0A84FF';
    }
    if (norm.includes('hogar') || norm.includes('servicio') || norm.includes('luz') || norm.includes('alquiler') || norm.includes('casa')) {
      return '#8B5CF6';
    }
    if (norm.includes('salud') || norm.includes('farmacia') || norm.includes('medico') || norm.includes('médico')) {
      return '#EF4444';
    }
    if (norm.includes('ocio') || norm.includes('salida') || norm.includes('entretenimiento') || norm.includes('cine')) {
      return '#EC4899';
    }
  }
  return FALLBACK_CATEGORY_COLORS[Math.abs(index) % FALLBACK_CATEGORY_COLORS.length];
}

/**
 * Encodes split ratio cleanly into description string for seamless database backward compatibility.
 */
export function encodeExpenseDescription(description: string, splitRatio?: SplitRatio): string {
  const clean = description.replace(/\s*\[split:(50_50|100_mine|100_partner)\]/gi, '').trim();
  if (!splitRatio || splitRatio === '50_50') {
    return clean;
  }
  return `${clean} [split:${splitRatio}]`;
}

/**
 * Decodes split ratio from raw description string.
 */
export function decodeExpenseDescription(rawDescription: string): {
  description: string;
  splitRatio: SplitRatio;
} {
  const match = (rawDescription || '').match(/\[split:(50_50|100_mine|100_partner)\]/i);
  if (match) {
    const splitRatio = match[1].toLowerCase() as SplitRatio;
    const clean = rawDescription.replace(/\s*\[split:(50_50|100_mine|100_partner)\]/gi, '').trim();
    return {
      description: clean || 'Gasto general',
      splitRatio,
    };
  }
  return {
    description: (rawDescription || '').trim() || 'Gasto general',
    splitRatio: '50_50',
  };
}

export type ParsedRecoveryInput =
  | { kind: 'session'; accessToken: string; refreshToken: string }
  | { kind: 'token_hash'; tokenHash: string }
  | { kind: 'code'; code: string }
  | { kind: 'otp'; token: string };

/**
 * Extracts Supabase recovery credentials from a pasted URL (e.g. http://localhost:3000/#access_token=...
 * or ?token_hash=... or mibilletera://reset-password#...) or a 6-digit OTP code.
 */
export function extractRecoveryParamsFromUrlOrCode(rawInput: string): ParsedRecoveryInput | null {
  const trimmed = (rawInput || '').trim();
  if (!trimmed) {
    return null;
  }

  const looksLikeUrlOrParams =
    trimmed.includes('://') ||
    trimmed.includes('access_token=') ||
    trimmed.includes('token_hash=') ||
    trimmed.includes('refresh_token=') ||
    trimmed.includes('?code=') ||
    trimmed.includes('&code=') ||
    trimmed.includes('?token=') ||
    trimmed.includes('&token=');

  if (looksLikeUrlOrParams) {
    const hashIndex = trimmed.indexOf('#');
    const queryIndex = trimmed.indexOf('?');

    const fragments: string[] = [];
    if (hashIndex !== -1) {
      fragments.push(trimmed.slice(hashIndex + 1));
    }
    if (queryIndex !== -1) {
      const end = hashIndex !== -1 && hashIndex > queryIndex ? hashIndex : trimmed.length;
      fragments.push(trimmed.slice(queryIndex + 1, end));
    }
    if (fragments.length === 0) {
      fragments.push(trimmed);
    }

    const combinedParams = new URLSearchParams();
    for (const frag of fragments) {
      const sp = new URLSearchParams(frag);
      sp.forEach((val, key) => {
        if (!combinedParams.has(key)) {
          combinedParams.set(key, val);
        }
      });
    }

    const accessToken = combinedParams.get('access_token');
    const refreshToken = combinedParams.get('refresh_token');
    if (accessToken && refreshToken) {
      return {
        kind: 'session',
        accessToken,
        refreshToken,
      };
    }

    const tokenHash = combinedParams.get('token_hash') || combinedParams.get('token');
    if (tokenHash) {
      return {
        kind: 'token_hash',
        tokenHash,
      };
    }

    const code = combinedParams.get('code');
    if (code) {
      return {
        kind: 'code',
        code,
      };
    }

    return null;
  }

  // Raw OTP code (e.g. 6-8 digit numeric/alphanumeric token)
  const cleanCode = trimmed.replace(/\s+/g, '');
  if (cleanCode.length >= 4 && cleanCode.length <= 64) {
    return {
      kind: 'otp',
      token: cleanCode,
    };
  }

  return null;
}

/**
 * Returns a local YYYY-MM-DD key for grouping expenses by calendar day.
 */
export function getDayGroupKey(isoDate: string): string {
  const d = parseSafeDate(isoDate);
  if (Number.isNaN(d.getTime())) {
    return '0000-00-00';
  }
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/**
 * Formats an ISO date into "Hoy", "Ayer", or short Spanish date ("15 nov 2026").
 */
export function formatDayGroupLabel(isoDate: string, now: Date = new Date()): string {
  const targetKey = getDayGroupKey(isoDate);
  const todayKey = getDayGroupKey(formatLocalIsoTimestamp(now));
  if (targetKey === todayKey) {
    return 'Hoy';
  }

  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 12, 0, 0);
  const yesterdayKey = getDayGroupKey(formatLocalIsoTimestamp(yesterday));
  if (targetKey === yesterdayKey) {
    return 'Ayer';
  }

  return formatShortDate(isoDate);
}

export const LOAN_RECORD_PREFIX = '[loan_record:v1:';

export function isLoanRecordDescription(rawDescription: string | null | undefined): boolean {
  if (!rawDescription || typeof rawDescription !== 'string') {
    return false;
  }
  return rawDescription.trimStart().startsWith(LOAN_RECORD_PREFIX);
}

export function encodeLoanRecordDescription(meta: LoanRecordMeta): string {
  const payload: LoanRecordMeta = {
    loanId: String(meta.loanId),
    type: meta.type === 'payment' ? 'payment' : 'loan',
    lenderId: String(meta.lenderId || ''),
    lenderName: String(meta.lenderName || 'Yo').trim(),
    borrowerId: String(meta.borrowerId || ''),
    borrowerName: String(meta.borrowerName || 'Pareja').trim(),
    note: String(meta.note || 'Préstamo personal').trim(),
  };
  const fallbackLabel =
    payload.type === 'payment'
      ? `Abono a préstamo: ${payload.note}`
      : `Préstamo (${payload.lenderName} → ${payload.borrowerName}): ${payload.note}`;
  return `${LOAN_RECORD_PREFIX}${JSON.stringify(payload)}] ${fallbackLabel}`;
}

export function decodeLoanRecordDescription(
  rawDescription: string | null | undefined,
): LoanRecordMeta | null {
  if (!isLoanRecordDescription(rawDescription)) {
    return null;
  }
  const trimmed = (rawDescription || '').trimStart();
  const afterPrefix = trimmed.slice(LOAN_RECORD_PREFIX.length);
  const closingIndex = afterPrefix.indexOf('}]');
  if (closingIndex === -1) {
    return null;
  }
  const jsonSlice = afterPrefix.slice(0, closingIndex + 1);
  try {
    const parsed = JSON.parse(jsonSlice) as Partial<LoanRecordMeta>;
    if (!parsed || typeof parsed !== 'object' || !parsed.loanId) {
      return null;
    }
    return {
      loanId: String(parsed.loanId),
      type: parsed.type === 'payment' ? 'payment' : 'loan',
      lenderId: String(parsed.lenderId || ''),
      lenderName: String(parsed.lenderName || 'Miembro').trim(),
      borrowerId: String(parsed.borrowerId || ''),
      borrowerName: String(parsed.borrowerName || 'Pareja').trim(),
      note: String(parsed.note || 'Préstamo').trim(),
    };
  } catch {
    return null;
  }
}

/**
 * Aggregates raw loan/payment rows into structured CoupleLoansSummary with active & settled loans.
 */
export function aggregateCoupleLoans(rows: RawLoanExpenseRow[]): CoupleLoansSummary {
  const loanMap = new Map<
    string,
    {
      row: RawLoanExpenseRow;
      meta: LoanRecordMeta;
      payments: LoanPaymentItem[];
    }
  >();

  const orphanPayments: { row: RawLoanExpenseRow; meta: LoanRecordMeta }[] = [];

  for (const row of rows) {
    const meta = decodeLoanRecordDescription(row.description);
    if (!meta) {
      continue;
    }

    if (meta.type === 'loan') {
      const existing = loanMap.get(meta.loanId);
      if (!existing || (existing.row.id < 0 && row.id > 0)) {
        loanMap.set(meta.loanId, {
          row,
          meta,
          payments: existing ? existing.payments : [],
        });
      }
    } else {
      orphanPayments.push({ row, meta });
    }
  }

  for (const { row, meta } of orphanPayments) {
    const target = loanMap.get(meta.loanId);
    if (target) {
      target.payments.push({
        id: row.id,
        loanId: meta.loanId,
        amount: Math.max(0, Number(row.amount) || 0),
        date: row.date,
        note: meta.note || 'Abono registrado',
      });
    }
  }

  const loans: CoupleLoan[] = Array.from(loanMap.values())
    .map(({ row, meta, payments }) => {
      const sortedPayments = [...payments].sort(
        (a, b) => parseSafeDate(b.date).getTime() - parseSafeDate(a.date).getTime(),
      );
      const principalAmount = Math.max(0, Number(row.amount) || 0);
      const paidAmount =
        Math.round(
          sortedPayments.reduce((sum, item) => sum + item.amount, 0) * 100,
        ) / 100;
      const remainingAmount = Math.max(
        0,
        Math.round((principalAmount - paidAmount) * 100) / 100,
      );
      const isSettled = remainingAmount < 0.01;
      const progressPercentage =
        principalAmount > 0
          ? Math.min(100, (paidAmount / principalAmount) * 100)
          : 100;

      return {
        loanId: meta.loanId,
        rowId: row.id,
        lenderId: meta.lenderId,
        lenderName: meta.lenderName,
        borrowerId: meta.borrowerId,
        borrowerName: meta.borrowerName,
        note: meta.note,
        principalAmount,
        paidAmount,
        remainingAmount,
        progressPercentage,
        isSettled,
        date: row.date,
        payments: sortedPayments,
      };
    })
    .sort((a, b) => parseSafeDate(b.date).getTime() - parseSafeDate(a.date).getTime());

  const activeLoans = loans.filter((l) => !l.isSettled);
  const settledLoans = loans.filter((l) => l.isSettled);

  const totalActiveDebt =
    Math.round(
      activeLoans.reduce((sum, l) => sum + l.remainingAmount, 0) * 100,
    ) / 100;

  const creditByMember = new Map<string, number>();
  for (const loan of activeLoans) {
    creditByMember.set(
      loan.lenderName,
      (creditByMember.get(loan.lenderName) || 0) + loan.remainingAmount,
    );
    creditByMember.set(
      loan.borrowerName,
      (creditByMember.get(loan.borrowerName) || 0) - loan.remainingAmount,
    );
  }

  let netCreditorName: string | null = null;
  let netDebtorName: string | null = null;
  let netAmount = 0;

  for (const [name, net] of creditByMember.entries()) {
    if (net > netAmount) {
      netAmount = Math.round(net * 100) / 100;
      netCreditorName = name;
    }
    if (net < -0.01) {
      netDebtorName = name;
    }
  }

  if (netAmount < 0.01 || !netCreditorName || !netDebtorName) {
    return {
      loans,
      activeLoans,
      settledLoans,
      totalActiveDebt,
      netDebtorName: null,
      netCreditorName: null,
      netAmount: 0,
      netSummaryText: 'Sin deudas de préstamos pendientes',
    };
  }

  return {
    loans,
    activeLoans,
    settledLoans,
    totalActiveDebt,
    netDebtorName,
    netCreditorName,
    netAmount,
    netSummaryText: `${netDebtorName} le debe ${formatCurrency(netAmount)} a ${netCreditorName} en préstamos activos`,
  };
}
