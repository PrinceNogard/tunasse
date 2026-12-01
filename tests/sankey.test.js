import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_STATE } from '../js/state.js';
import { calculateBudgets } from '../js/finance.js';
import {
  buildSpendingSankeyModel,
  computeSankeyLayout,
  renderSankeySvgHtml
} from '../js/sankey.js';

describe('Sankey Spending Diagram Engine', () => {
  it('conserves exact flow from partners through accounts to every spending line', () => {
    const state = JSON.parse(JSON.stringify(DEFAULT_STATE));
    const budgets = calculateBudgets(state);
    const model = buildSpendingSankeyModel(state, budgets, { period: 'monthly' });

    const col0Sum = model.nodes.filter(n => n.col === 0).reduce((s, n) => s + n.value, 0);
    const col1Sum = model.nodes.filter(n => n.col === 1).reduce((s, n) => s + n.value, 0);
    const col2Sum = model.nodes.filter(n => n.col === 2).reduce((s, n) => s + n.value, 0);

    assert.ok(Math.abs(col0Sum - budgets.globalMonthlyBudget) < 0.01);
    assert.ok(Math.abs(col1Sum - budgets.globalMonthlyBudget) < 0.01);
    assert.ok(Math.abs(col2Sum - budgets.globalMonthlyBudget) < 0.01);
    assert.equal(
      model.nodes.filter(n => n.col === 2).length,
      state.lclItems.length + state.revolutEnvelopes.length
    );
  });

  it('scales all node and link values by 12 when period is annual', () => {
    const state = JSON.parse(JSON.stringify(DEFAULT_STATE));
    const budgets = calculateBudgets(state);
    const monthly = buildSpendingSankeyModel(state, budgets, { period: 'monthly' });
    const annual = buildSpendingSankeyModel(state, budgets, { period: 'annual' });

    assert.ok(Math.abs(annual.totalValue - monthly.totalValue * 12) < 0.01);
    assert.equal(annual.links.length, monthly.links.length);
  });

  it('includes direct loan branch when simulator method is direct', () => {
    const state = JSON.parse(JSON.stringify(DEFAULT_STATE));
    state.simulator.method = 'direct';
    const budgets = calculateBudgets(state);
    const model = buildSpendingSankeyModel(state, budgets, { period: 'monthly' });

    assert.ok(model.nodes.some(n => n.id === 'acct-loan'));
    assert.ok(model.nodes.some(n => n.id === 'exp-loan-direct'));
  });

  it('computes non-overlapping layout coordinates and valid SVG markup', () => {
    const state = JSON.parse(JSON.stringify(DEFAULT_STATE));
    const budgets = calculateBudgets(state);
    const model = buildSpendingSankeyModel(state, budgets, { period: 'monthly' });
    const layout = computeSankeyLayout(model);

    assert.equal(layout.nodes.length, model.nodes.length);
    assert.equal(layout.links.length, model.links.length);

    const rightLabelsY = layout.nodes.filter(n => n.col === 2).map(n => n.labelY);
    for (let i = 1; i < rightLabelsY.length; i++) {
      assert.ok(rightLabelsY[i] - rightLabelsY[i - 1] >= 18, 'Right labels must not overlap vertically');
    }

    const svgHtml = renderSankeySvgHtml(model, layout);
    assert.ok(svgHtml.includes('<svg'));
    assert.ok(svgHtml.includes('sankey-link'));
    assert.ok(svgHtml.includes('Courses &amp; Alimentation'));
    assert.ok(svgHtml.includes('Mensualité Prêt Immobilier LCL'));
  });

  it('includes personal expense branches per partner when includePersonal is enabled', () => {
    const state = JSON.parse(JSON.stringify(DEFAULT_STATE));
    state.personalExpenses = [
      { id: 'pers-a', ownerId: 'p1', label: 'Forfait 5G', category: 'Télécoms & Abos', amount: 25 },
      { id: 'pers-b', ownerId: 'p2', label: 'Mutuelle', category: 'Santé & Mutuelle', amount: 45 }
    ];
    const budgets = calculateBudgets(state);

    const withPers = buildSpendingSankeyModel(state, budgets, { period: 'monthly', includePersonal: true });
    assert.ok(withPers.nodes.some(n => n.id === 'acct-pers-p1'));
    assert.ok(withPers.nodes.some(n => n.id === 'acct-pers-p2'));
    assert.ok(Math.abs(withPers.totalValue - (budgets.globalMonthlyBudget + 70)) < 0.01);

    const withoutPers = buildSpendingSankeyModel(state, budgets, { period: 'monthly', includePersonal: false });
    assert.ok(!withoutPers.nodes.some(n => n.id === 'acct-pers-p1'));
    assert.ok(Math.abs(withoutPers.totalValue - budgets.globalMonthlyBudget) < 0.01);
  });
});
