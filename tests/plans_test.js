// Unit tests for paycheck plans: the month's targets, what each paycheck gets, and plans kept by name.
const { matchingPlan, monthPlan, planFor, planTotal, sharesOf, withPlan } = await import('../src/model/plans.ts');
let failed = 0;
let count = 0;
const eq = (name, got, want) => {
  count++;
  if (JSON.stringify(got) !== JSON.stringify(want)) {
    failed++;
    console.log('FAIL', name, 'got', JSON.stringify(got), 'want', JSON.stringify(want));
  }
};
const plan = (needs, wants, savings, invest) => ({ needs, wants, savings, invest });
const check = (net, own) => ({ id: 'p', date: '2026-12-11', src: '', gross: net, tax: 0, net, to: '', ...(own ? { plan: own } : {}) });
const percent = { id: 'targets', ...plan(50, 30, 10, 10) };
const flat = { id: 'targets', ...plan(1200, 600, 0, 400), m_needs: 'amt', m_wants: 'amt', m_savings: 'amt', m_invest: 'amt' };
const month = (checks, targets) => { const { total, plans } = monthPlan(checks, targets); return { total, plans }; };

// percent targets
eq('no paychecks', month([], percent), { total: plan(0, 0, 0, 0), plans: [] });
eq('usual shares', month([check(1000), check(2000)], percent), { total: plan(1500, 900, 300, 300), plans: [plan(500, 300, 100, 100), plan(1000, 600, 200, 200)] });
eq('one with its own', month([check(1000, plan(900, 100, 0, 0)), check(2000)], percent), { total: plan(1900, 700, 200, 200), plans: [plan(900, 100, 0, 0), plan(1000, 600, 200, 200)] });
eq('cents add up to the check', planTotal(monthPlan([check(1145.13)], { id: 'targets', ...plan(33, 33, 33, 1) }).plans[0]).toFixed(2), '1145.13');
eq('usual still counts', [monthPlan([], percent).usesUsual, monthPlan([check(9), check(9, plan(9, 0, 0, 0))], percent).usesUsual, monthPlan([check(9, plan(9, 0, 0, 0))], percent).usesUsual], [true, true, false]);

// dollar targets are for the month
eq('dollars without a paycheck', month([], flat), { total: plan(1200, 600, 0, 400), plans: [] });
eq('dollars shared by size', month([check(500), check(1500)], flat), { total: plan(1200, 600, 0, 400), plans: [plan(300, 150, 0, 100), plan(900, 450, 0, 300)] });
eq('the other check gets what is left', month([check(1100, plan(900, 100, 0, 100)), check(1100)], flat), { total: plan(1200, 600, 0, 400), plans: [plan(900, 100, 0, 100), plan(300, 500, 0, 300)] });
eq('more than the month needs', month([check(1500, plan(1400, 100, 0, 0)), check(1000)], flat), { total: plan(1400, 600, 0, 400), plans: [plan(1400, 100, 0, 0), plan(0, 500, 0, 400)] });
eq('all with their own: just added up', month([check(1000, plan(900, 100, 0, 0)), check(1000, plan(300, 300, 200, 200))], flat).total, plan(1200, 400, 200, 200));
eq('a paycheck of 0', month([check(0)], flat).plans, [plan(0, 0, 0, 0)]);

// plans kept by name
const rent = { id: 'plan_1', name: 'Rent check', ...sharesOf(plan(900, 145, 0, 100), 1145) };
eq('same amounts on the same check', planFor(rent, 1145), plan(900, 145, 0, 100));
eq('scaled to another', planFor({ ...plan(80, 10, 0, 10) }, 2000), plan(1600, 200, 0, 200));
eq('what was left unplanned stays unplanned', planTotal(planFor(sharesOf(plan(500, 0, 0, 0), 1000), 2000)), 1000);
eq('found by its amounts', matchingPlan(plan(900, 145, 0, 100), 1145, [rent])?.name, 'Rent check');
eq('changed since', matchingPlan(plan(890, 155, 0, 100), 1145, [rent])?.name, undefined);
eq('no plan', matchingPlan(undefined, 1145, [rent])?.name, undefined);
eq('exact to the cent on an odd check', planFor(sharesOf(plan(1217.6, 672.53, 0, 400), 2290.13), 2290.13), plan(1217.6, 672.53, 0, 400));
eq('taking a plan off', withPlan(check(5, plan(5, 0, 0, 0)), undefined), check(5));
console.log(`${count - failed}/${count} plan checks passed`);
process.exit(failed ? 1 : 0);
