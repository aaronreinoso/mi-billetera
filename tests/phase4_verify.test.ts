import assert from 'node:assert';
import { calculateCoupleBalance } from '../src/utils/balance';
import {
  aggregateCoupleLoans,
  codeToGroupId,
  decodeExpenseDescription,
  decodeLoanRecordDescription,
  encodeExpenseDescription,
  encodeLoanRecordDescription,
  extractRecoveryParamsFromUrlOrCode,
  formatDayGroupLabel,
  formatLocalIsoTimestamp,
  formatShortDate,
  getDayGroupKey,
  groupIdToCode,
  isLoanRecordDescription,
  isSameMonthAndYear,
} from '../src/utils/formatters';
import type { Expense, RawLoanExpenseRow } from '../src/types';

function makeExpense(
  id: number,
  amount: number,
  description: string,
  fullName: string,
  splitRatio: '50_50' | '100_mine' | '100_partner' = '50_50',
): Expense {
  return {
    id,
    amount,
    description,
    date: '2026-11-05T12:00:00.000Z',
    category_id: 1,
    profile_id: `profile-${fullName}`,
    group_id: 'group-123',
    profiles: { full_name: fullName },
    split_ratio: splitRatio,
  };
}

console.log('--- Testing calculateCoupleBalance ---');

// 1. Empty expenses
{
  const res = calculateCoupleBalance([]);
  assert.strictEqual(res.isBalanced, true);
  assert.strictEqual(res.transferAmount, 0);
  console.log('✓ Empty expenses is balanced');
}

// 2. Pure 50/50 single member (Alice paid 100)
{
  const expenses = [makeExpense(1, 100, 'Supermercado', 'Alice', '50_50')];
  const res = calculateCoupleBalance(expenses);
  assert.strictEqual(res.isBalanced, false);
  assert.strictEqual(res.transferAmount, 50);
  assert.strictEqual(res.creditorName, 'Alice');
  assert.strictEqual(res.debtorName, 'Tu pareja');
  console.log('✓ Single member 50/50: Partner owes half');
}

// 3. Pure 100% personal (100% Mío) single member (Alice paid 100 for herself)
{
  const expenses = [makeExpense(1, 100, 'Ropa personal', 'Alice', '100_mine')];
  const res = calculateCoupleBalance(expenses);
  assert.strictEqual(res.isBalanced, true);
  assert.strictEqual(res.transferAmount, 0);
  assert.strictEqual(res.debtorName, null);
  console.log('✓ Single member 100% personal: Balanced, no debt generated');
}

// 4. Pure 100% partner (100% Pareja) single member (Alice paid 100 on behalf of Bob)
{
  const expenses = [makeExpense(1, 100, 'Regalo para Bob', 'Alice', '100_partner')];
  const res = calculateCoupleBalance(expenses);
  assert.strictEqual(res.isBalanced, false);
  assert.strictEqual(res.transferAmount, 100);
  assert.strictEqual(res.creditorName, 'Alice');
  assert.strictEqual(res.debtorName, 'Tu pareja');
  console.log('✓ Single member 100% partner: Partner owes 100%');
}

// 5. Two members: Both paid 100 (50/50)
{
  const expenses = [
    makeExpense(1, 100, 'Supermercado', 'Alice', '50_50'),
    makeExpense(2, 100, 'Servicios', 'Bob', '50_50'),
  ];
  const res = calculateCoupleBalance(expenses);
  assert.strictEqual(res.isBalanced, true);
  assert.strictEqual(res.transferAmount, 0);
  console.log('✓ Two members equal 50/50: Balanced');
}

// 6. Two members: Alice paid 100 (50/50), Bob paid 40 (50/50)
// Alice share paid = 100, Bob share paid = 40. Target = 70. Bob owes Alice 30.
{
  const expenses = [
    makeExpense(1, 100, 'Supermercado', 'Alice', '50_50'),
    makeExpense(2, 40, 'Farmacia', 'Bob', '50_50'),
  ];
  const res = calculateCoupleBalance(expenses);
  assert.strictEqual(res.isBalanced, false);
  assert.strictEqual(res.transferAmount, 30);
  assert.strictEqual(res.debtorName, 'Bob');
  assert.strictEqual(res.creditorName, 'Alice');
  console.log('✓ Two members unequal 50/50: Bob owes Alice 30');
}

// 7. Two members with 100% personal:
// Alice paid 100 (50/50), Bob paid 100 (100% mine).
// For couple balance, Bob's 100 is personal. Alice paid 100 shared, so Bob owes Alice 50.
{
  const expenses = [
    makeExpense(1, 100, 'Cena compartida', 'Alice', '50_50'),
    makeExpense(2, 100, 'Videojuego propio', 'Bob', '100_mine'),
  ];
  const res = calculateCoupleBalance(expenses);
  assert.strictEqual(res.isBalanced, false);
  assert.strictEqual(res.transferAmount, 50);
  assert.strictEqual(res.debtorName, 'Bob');
  assert.strictEqual(res.creditorName, 'Alice');
  console.log('✓ Two members with personal expense: Personal does not clear shared debt');
}

// 8. Two members with 100% partner:
// Alice paid 50 (50/50) -> Bob owes Alice 25.
// Bob paid 25 (100% partner on behalf of Alice) -> Alice owes Bob 25.
// Net should be 0 (Balanced!).
{
  const expenses = [
    makeExpense(1, 50, 'Almuerzo', 'Alice', '50_50'),
    makeExpense(2, 25, 'Farmacia de Alice', 'Bob', '100_partner'),
  ];
  const res = calculateCoupleBalance(expenses);
  assert.strictEqual(res.isBalanced, true);
  assert.strictEqual(res.transferAmount, 0);
  console.log('✓ Two members with on-behalf expense: Perfectly offsets debt');
}

console.log('\n--- Testing Description Tagging & Backward Compatibility ---');

// 9. Encode / decode description
{
  const desc1 = encodeExpenseDescription('Supermercado', '50_50');
  assert.strictEqual(desc1, 'Supermercado');
  const dec1 = decodeExpenseDescription(desc1);
  assert.strictEqual(dec1.description, 'Supermercado');
  assert.strictEqual(dec1.splitRatio, '50_50');

  const desc2 = encodeExpenseDescription('Zapatos nuevos', '100_mine');
  assert.strictEqual(desc2, 'Zapatos nuevos [split:100_mine]');
  const dec2 = decodeExpenseDescription(desc2);
  assert.strictEqual(dec2.description, 'Zapatos nuevos');
  assert.strictEqual(dec2.splitRatio, '100_mine');

  const desc3 = encodeExpenseDescription('Curso de Bob', '100_partner');
  assert.strictEqual(desc3, 'Curso de Bob [split:100_partner]');
  const dec3 = decodeExpenseDescription(desc3);
  assert.strictEqual(dec3.description, 'Curso de Bob');
  assert.strictEqual(dec3.splitRatio, '100_partner');
  console.log('✓ Description split tag encoding and decoding work seamlessly');
}

console.log('\n--- Testing Household Code & Group UUID Mapping ---');

// 10. Code to GroupId and back
{
  const code = 'K7B9X2';
  const groupId = codeToGroupId(code);
  assert.match(groupId, /^00000000-0000-4000-a000-[0-9a-f]{12}$/);
  const backCode = groupIdToCode(groupId);
  assert.strictEqual(backCode, code);

  // Standard UUID format handling
  const directUuid = 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d';
  assert.strictEqual(codeToGroupId(directUuid), directUuid);

  console.log('✓ codeToGroupId and groupIdToCode bi-directional mapping works');
}

console.log('\n--- Testing Timezone-Safe Local Dates & Late-Night Timestamps ---');

// 11. Date-only strings ('YYYY-MM-DD') and late-night local timestamps
{
  // A Postgres date-only string on the 1st of November must stay in November (month 10) even in UTC-5
  assert.strictEqual(isSameMonthAndYear('2026-11-01', 10, 2026), true);
  assert.strictEqual(isSameMonthAndYear('2026-11-01', 9, 2026), false);

  const shortLabel = formatShortDate('2026-11-01');
  assert.ok(shortLabel.includes('01') || shortLabel.includes('1'));

  // Late-night local timestamp (23:45 on Nov 30, 2026) formatted with formatLocalIsoTimestamp
  const lateNight = new Date(2026, 10, 30, 23, 45, 0, 0);
  const localIso = formatLocalIsoTimestamp(lateNight);
  assert.ok(localIso.startsWith('2026-11-30T23:45:00'));
  assert.strictEqual(isSameMonthAndYear(localIso, 10, 2026), true);
  console.log('✓ Timezone-safe date parsing and local ISO formatting prevent UTC day/month shifts');
}

console.log('\n--- Testing Password Recovery URL & Code Extraction ---');

// 12. Recovery URL and OTP code parsing
{
  // Case A: Full localhost hash link from Supabase email
  const localhostHash =
    'http://localhost:3000/#access_token=eyJhbGciOiJIUzI1NiJ9&refresh_token=rfr_987654&type=recovery';
  const parsedA = extractRecoveryParamsFromUrlOrCode(localhostHash);
  assert.deepStrictEqual(parsedA, {
    kind: 'session',
    accessToken: 'eyJhbGciOiJIUzI1NiJ9',
    refreshToken: 'rfr_987654',
  });

  // Case B: Token hash link from Supabase email
  const localhostTokenHash =
    'http://localhost:3000/?token_hash=pkce_hash_abc123&type=recovery';
  const parsedB = extractRecoveryParamsFromUrlOrCode(localhostTokenHash);
  assert.deepStrictEqual(parsedB, {
    kind: 'token_hash',
    tokenHash: 'pkce_hash_abc123',
  });

  // Case C: Custom scheme deep link
  const deepLink =
    'mibilletera://reset-password#access_token=tok_111&refresh_token=ref_222&type=recovery';
  const parsedC = extractRecoveryParamsFromUrlOrCode(deepLink);
  assert.deepStrictEqual(parsedC, {
    kind: 'session',
    accessToken: 'tok_111',
    refreshToken: 'ref_222',
  });

  // Case D: 6-digit OTP code
  const parsedD = extractRecoveryParamsFromUrlOrCode('  482910  ');
  assert.deepStrictEqual(parsedD, {
    kind: 'otp',
    token: '482910',
  });

  console.log('✓ extractRecoveryParamsFromUrlOrCode handles localhost links, token_hash, deep links, and OTP codes');
}

console.log('\n--- Testing Phase 6: Detailed 50/50 Breakdown & Aaron ($40) vs Gisselle ($35) Scenario ---');

// 13. Exact real-world scenario: Aaron paid $40 ($10 shared + $30 personal) & Gisselle paid $35 ($20 shared + $15 for Aaron) -> Aaron owes Gisselle $20!
{
  const expenses = [
    makeExpense(1, 10, 'Panadería compartida', 'Aaron', '50_50'),
    makeExpense(2, 30, 'Videojuego propio', 'Aaron', '100_mine'),
    makeExpense(3, 20, 'Supermercado', 'Gisselle', '50_50'),
    makeExpense(4, 15, 'Encargo de Aaron', 'Gisselle', '100_partner'),
  ];
  const res = calculateCoupleBalance(expenses);
  assert.strictEqual(res.totalSpent, 75);
  assert.strictEqual(res.isBalanced, false);
  assert.strictEqual(res.debtorName, 'Aaron');
  assert.strictEqual(res.creditorName, 'Gisselle');
  assert.strictEqual(res.transferAmount, 20);

  const aaronMember = res.members.find((m) => m.name === 'Aaron')!;
  const gisselleMember = res.members.find((m) => m.name === 'Gisselle')!;
  assert.strictEqual(aaronMember.total, 40);
  assert.strictEqual(aaronMember.shared5050Total, 10);
  assert.strictEqual(aaronMember.personalTotal, 30);
  assert.strictEqual(aaronMember.creditGenerated, 5);

  assert.strictEqual(gisselleMember.total, 35);
  assert.strictEqual(gisselleMember.shared5050Total, 20);
  assert.strictEqual(gisselleMember.paidForPartnerTotal, 15);
  assert.strictEqual(gisselleMember.creditGenerated, 25);

  assert.strictEqual(res.explanationLines.length, 3);
  assert.ok(res.explanationLines[0].includes('Aaron pagó $40.00'));
  assert.ok(res.explanationLines[1].includes('Gisselle pagó $35.00'));
  assert.ok(res.explanationLines[2].includes('$20.00'));

  // Now simulate 1-Tap Settlement ("Saldar $20.00"): Aaron records $20.00 with '100_partner'
  const settledExpenses = [
    ...expenses,
    makeExpense(5, 20, 'Liquidación 50/50 (Aaron → Gisselle)', 'Aaron', '100_partner'),
  ];
  const settledRes = calculateCoupleBalance(settledExpenses);
  assert.strictEqual(settledRes.isBalanced, true);
  assert.strictEqual(settledRes.transferAmount, 0);
  console.log('✓ Detailed 50/50 breakdown and 1-tap settlement verified');
}

console.log('\n--- Testing Phase 6: Couple Loans & Partial Repayments (Abonos) ---');

// 14. Loan encoding, decoding, and partial/full repayment aggregation
{
  const loanDesc = encodeLoanRecordDescription({
    loanId: 'loan_001',
    type: 'loan',
    lenderId: 'u_aaron',
    lenderName: 'Aaron',
    borrowerId: 'u_gisselle',
    borrowerName: 'Gisselle',
    note: 'Efectivo para compras',
  });
  assert.strictEqual(isLoanRecordDescription(loanDesc), true);
  assert.strictEqual(isLoanRecordDescription('Supermercado normal'), false);

  const decodedLoan = decodeLoanRecordDescription(loanDesc);
  assert.ok(decodedLoan);
  assert.strictEqual(decodedLoan.loanId, 'loan_001');
  assert.strictEqual(decodedLoan.type, 'loan');
  assert.strictEqual(decodedLoan.lenderName, 'Aaron');
  assert.strictEqual(decodedLoan.borrowerName, 'Gisselle');

  const payment1Desc = encodeLoanRecordDescription({
    loanId: 'loan_001',
    type: 'payment',
    lenderId: 'u_aaron',
    lenderName: 'Aaron',
    borrowerId: 'u_gisselle',
    borrowerName: 'Gisselle',
    note: 'Primer abono',
  });

  const rows: RawLoanExpenseRow[] = [
    {
      id: 101,
      amount: 100,
      description: loanDesc,
      date: '2026-11-10T10:00:00.000-05:00',
      profile_id: 'u_aaron',
      group_id: 'g_1',
    },
    {
      id: 102,
      amount: 40,
      description: payment1Desc,
      date: '2026-11-12T15:00:00.000-05:00',
      profile_id: 'u_gisselle',
      group_id: 'g_1',
    },
  ];

  const summary1 = aggregateCoupleLoans(rows);
  assert.strictEqual(summary1.loans.length, 1);
  assert.strictEqual(summary1.activeLoans.length, 1);
  assert.strictEqual(summary1.settledLoans.length, 0);
  assert.strictEqual(summary1.activeLoans[0].principalAmount, 100);
  assert.strictEqual(summary1.activeLoans[0].paidAmount, 40);
  assert.strictEqual(summary1.activeLoans[0].remainingAmount, 60);
  assert.strictEqual(summary1.activeLoans[0].progressPercentage, 40);
  assert.strictEqual(summary1.netDebtorName, 'Gisselle');
  assert.strictEqual(summary1.netCreditorName, 'Aaron');
  assert.strictEqual(summary1.netAmount, 60);

  // Add second payment of $60 to settle the loan in full
  const payment2Desc = encodeLoanRecordDescription({
    loanId: 'loan_001',
    type: 'payment',
    lenderId: 'u_aaron',
    lenderName: 'Aaron',
    borrowerId: 'u_gisselle',
    borrowerName: 'Gisselle',
    note: 'Liquidación total',
  });
  const summary2 = aggregateCoupleLoans([
    ...rows,
    {
      id: 103,
      amount: 60,
      description: payment2Desc,
      date: '2026-11-15T18:00:00.000-05:00',
      profile_id: 'u_gisselle',
      group_id: 'g_1',
    },
  ]);
  assert.strictEqual(summary2.activeLoans.length, 0);
  assert.strictEqual(summary2.settledLoans.length, 1);
  assert.strictEqual(summary2.settledLoans[0].isSettled, true);
  assert.strictEqual(summary2.settledLoans[0].remainingAmount, 0);
  assert.strictEqual(summary2.netAmount, 0);
  console.log('✓ Couple loans encoding, partial repayments (abonos), and full settlement work seamlessly');
}

// 15. Daily group headers ("Hoy", "Ayer", date)
{
  const refNow = new Date(2026, 10, 17, 14, 0, 0);
  assert.strictEqual(formatDayGroupLabel('2026-11-17T09:30:00.000-05:00', refNow), 'Hoy');
  assert.strictEqual(formatDayGroupLabel('2026-11-16T21:15:00.000-05:00', refNow), 'Ayer');
  assert.strictEqual(getDayGroupKey('2026-11-17T23:50:00.000-05:00'), '2026-11-17');
  console.log('✓ Daily grouping labels (Hoy, Ayer) work accurately');
}

console.log('\n🎉 ALL PHASE 4, PHASE 5 & PHASE 6 UNIT TESTS PASSED SUCCESSFULLY!');
