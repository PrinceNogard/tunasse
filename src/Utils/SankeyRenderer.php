<?php
declare(strict_types=1);

namespace Tunasse\Utils;

/**
 * Server-Side Sankey SVG Renderer (mirrors js/sankey.js for instant first-paint display)
 */
class SankeyRenderer
{
    private const LCL_META = [
        'credit' => ['icon' => '🏦', 'palette' => ['#0ea5e9', '#38bdf8', '#0284c7', '#6366f1']],
        'taxe' => ['icon' => '🏛️', 'palette' => ['#06b6d4', '#22d3ee']],
        'maintenance' => ['icon' => '🔧', 'palette' => ['#14b8a6', '#2dd4bf']],
    ];

    private const REV_PALETTE = ['#8b5cf6', '#10b981', '#f59e0b', '#ec4899', '#a855f7', '#64748b'];

    private const PERS_ICONS = [
        'Télécoms & Abos' => '📱',
        'Transport & Auto' => '🚗',
        'Santé & Mutuelle' => '🏥',
        'Sport & Loisirs' => '🏋️',
        'Achats & Perso' => '🛍️',
        'Épargne & Impôts' => '🏦',
        'Autres' => '📦',
    ];

    public static function renderHtml(array $state, array $budgets, bool $includePersonal = true): string
    {
        $split = $budgets['split'] ?? [];
        $loan = $budgets['loan'] ?? [];
        $p1 = $split['p1'] ?? ($state['profiles'][0] ?? ['id' => 'p1', 'name' => 'Axel', 'color' => '#0ea5e9']);
        $p2 = $split['p2'] ?? ($state['profiles'][1] ?? ['id' => 'p2', 'name' => 'Ariane', 'color' => '#8b5cf6']);

        $lclItems = array_values(array_filter($state['lclItems'] ?? [], fn($it) => (float)($it['amount'] ?? 0) > 0));
        usort($lclItems, fn($a, $b) => ((float)$b['amount']) <=> ((float)$a['amount']));

        $revEnvs = array_values(array_filter($state['revolutEnvelopes'] ?? [], fn($env) => (float)($env['budget'] ?? 0) > 0));
        usort($revEnvs, fn($a, $b) => ((float)$b['budget']) <=> ((float)$a['budget']));

        $persItems = $includePersonal
            ? array_values(array_filter($state['personalExpenses'] ?? [], fn($pe) => (float)($pe['amount'] ?? 0) > 0))
            : [];
        usort($persItems, fn($a, $b) => ((float)$b['amount']) <=> ((float)$a['amount']));

        $p1Id = (string)($p1['id'] ?? 'p1');
        $p2Id = (string)($p2['id'] ?? 'p2');
        $p1Pers = array_values(array_filter($persItems, fn($pe) => ($pe['ownerId'] ?? '') === $p1Id));
        $p2Pers = array_values(array_filter($persItems, fn($pe) => ($pe['ownerId'] ?? '') === $p2Id));

        $lclTotal = array_sum(array_map(fn($it) => (float)$it['amount'], $lclItems));
        $revTotal = array_sum(array_map(fn($env) => (float)$env['budget'], $revEnvs));
        $p1PersTotal = array_sum(array_map(fn($pe) => (float)$pe['amount'], $p1Pers));
        $p2PersTotal = array_sum(array_map(fn($pe) => (float)$pe['amount'], $p2Pers));

        $p1LclPos = max(0.0, (float)($split['p1Lcl'] ?? 0.0));
        $p2LclPos = max(0.0, (float)($split['p2Lcl'] ?? 0.0));
        $lclSum = $p1LclPos + $p2LclPos;
        $lclScale = ($lclTotal > 0 && $lclSum > 0 && abs($lclSum - $lclTotal) > 0.01) ? ($lclTotal / $lclSum) : 1.0;
        $p1Lcl = $p1LclPos * $lclScale;
        $p2Lcl = $p2LclPos * $lclScale;

        $p1Rev = max(0.0, (float)($split['p1Rev'] ?? 0.0));
        $p2Rev = max(0.0, (float)($split['p2Rev'] ?? 0.0));
        $isDirect = (($loan['method'] ?? '') === 'direct') && ((float)($loan['monthlyPayment'] ?? 0) > 0);
        $directLoan = $isDirect ? (float)$loan['monthlyPayment'] : 0.0;
        $p1Loan = ($isDirect && !empty($split['isP1Borrower'])) ? $directLoan : 0.0;
        $p2Loan = ($isDirect && empty($split['isP1Borrower'])) ? $directLoan : 0.0;

        $p1Val = $p1Lcl + $p1Rev + $p1Loan + $p1PersTotal;
        $p2Val = $p2Lcl + $p2Rev + $p2Loan + $p2PersTotal;
        $total = $p1Val + $p2Val;

        if ($total <= 0.0) {
            return '<div class="sankey-empty">Aucune dépense active à visualiser pour le moment.</div>';
        }

        $nodes = [];
        $links = [];
        if ($p1Val > 0) $nodes['p1'] = ['id' => 'p1', 'col' => 0, 'label' => (string)($p1['name'] ?? 'Axel'), 'color' => (string)($p1['color'] ?? '#0ea5e9'), 'value' => $p1Val];
        if ($p2Val > 0) $nodes['p2'] = ['id' => 'p2', 'col' => 0, 'label' => (string)($p2['name'] ?? 'Ariane'), 'color' => (string)($p2['color'] ?? '#8b5cf6'), 'value' => $p2Val];

        if ($lclTotal > 0) $nodes['acct-lcl'] = ['id' => 'acct-lcl', 'col' => 1, 'label' => 'Compte Joint LCL', 'color' => '#0ea5e9', 'value' => $lclTotal];
        if ($revTotal > 0) $nodes['acct-rev'] = ['id' => 'acct-rev', 'col' => 1, 'label' => 'Compte Revolut', 'color' => '#8b5cf6', 'value' => $revTotal];
        if ($directLoan > 0) $nodes['acct-loan'] = ['id' => 'acct-loan', 'col' => 1, 'label' => 'Prêt Familial', 'color' => '#f59e0b', 'value' => $directLoan];
        if ($p1PersTotal > 0) $nodes['acct-pers-p1'] = ['id' => 'acct-pers-p1', 'col' => 1, 'label' => 'Perso ' . ($p1['name'] ?? 'P1'), 'color' => '#06b6d4', 'value' => $p1PersTotal];
        if ($p2PersTotal > 0) $nodes['acct-pers-p2'] = ['id' => 'acct-pers-p2', 'col' => 1, 'label' => 'Perso ' . ($p2['name'] ?? 'P2'), 'color' => '#ec4899', 'value' => $p2PersTotal];

        if ($p1Lcl > 0) $links[] = ['source' => 'p1', 'target' => 'acct-lcl', 'value' => $p1Lcl];
        if ($p2Lcl > 0) $links[] = ['source' => 'p2', 'target' => 'acct-lcl', 'value' => $p2Lcl];
        if ($p1Rev > 0) $links[] = ['source' => 'p1', 'target' => 'acct-rev', 'value' => $p1Rev];
        if ($p2Rev > 0) $links[] = ['source' => 'p2', 'target' => 'acct-rev', 'value' => $p2Rev];
        if ($p1Loan > 0) $links[] = ['source' => 'p1', 'target' => 'acct-loan', 'value' => $p1Loan];
        if ($p2Loan > 0) $links[] = ['source' => 'p2', 'target' => 'acct-loan', 'value' => $p2Loan];
        if ($p1PersTotal > 0) $links[] = ['source' => 'p1', 'target' => 'acct-pers-p1', 'value' => $p1PersTotal];
        if ($p2PersTotal > 0) $links[] = ['source' => 'p2', 'target' => 'acct-pers-p2', 'value' => $p2PersTotal];

        foreach ($lclItems as $idx => $it) {
            $val = (float)$it['amount'];
            $cat = self::LCL_META[$it['category'] ?? 'credit'] ?? self::LCL_META['credit'];
            $nid = 'exp-lcl-' . ($it['id'] ?? $idx);
            $nodes[$nid] = ['id' => $nid, 'col' => 2, 'label' => (string)($it['label'] ?? 'Charge LCL'), 'icon' => $cat['icon'], 'color' => $cat['palette'][$idx % count($cat['palette'])], 'value' => $val];
            $links[] = ['source' => 'acct-lcl', 'target' => $nid, 'value' => $val];
        }
        foreach ($revEnvs as $idx => $env) {
            $val = (float)$env['budget'];
            $nid = 'exp-rev-' . ($env['id'] ?? $idx);
            $nodes[$nid] = ['id' => $nid, 'col' => 2, 'label' => (string)($env['name'] ?? 'Enveloppe Revolut'), 'icon' => (string)($env['icon'] ?? '📁'), 'color' => (string)($env['color'] ?? self::REV_PALETTE[$idx % count(self::REV_PALETTE)]), 'value' => $val];
            $links[] = ['source' => 'acct-rev', 'target' => $nid, 'value' => $val];
        }
        if ($directLoan > 0) {
            $nodes['exp-loan-direct'] = ['id' => 'exp-loan-direct', 'col' => 2, 'label' => 'Équilibrage Prêt Familial', 'icon' => '🤝', 'color' => '#f59e0b', 'value' => $directLoan];
            $links[] = ['source' => 'acct-loan', 'target' => 'exp-loan-direct', 'value' => $directLoan];
        }
        foreach ($p1Pers as $idx => $pe) {
            $val = (float)$pe['amount'];
            $nid = 'exp-pers-p1-' . ($pe['id'] ?? $idx);
            $nodes[$nid] = ['id' => $nid, 'col' => 2, 'label' => ($pe['label'] ?? 'Perso') . ' (' . ($p1['initials'] ?? 'P1') . ')', 'icon' => self::PERS_ICONS[$pe['category'] ?? 'Autres'] ?? '📦', 'color' => '#06b6d4', 'value' => $val];
            $links[] = ['source' => 'acct-pers-p1', 'target' => $nid, 'value' => $val];
        }
        foreach ($p2Pers as $idx => $pe) {
            $val = (float)$pe['amount'];
            $nid = 'exp-pers-p2-' . ($pe['id'] ?? $idx);
            $nodes[$nid] = ['id' => $nid, 'col' => 2, 'label' => ($pe['label'] ?? 'Perso') . ' (' . ($p2['initials'] ?? 'P2') . ')', 'icon' => self::PERS_ICONS[$pe['category'] ?? 'Autres'] ?? '📦', 'color' => '#ec4899', 'value' => $val];
            $links[] = ['source' => 'acct-pers-p2', 'target' => $nid, 'value' => $val];
        }

        return self::renderSvg($nodes, $links, $total);
    }

    private static function renderSvg(array $nodes, array $links, float $total): string
    {
        $width = 1120;
        $padTop = 48;
        $padBot = 36;
        $nodeW = 18;
        $colX = [170, 445, 700];
        $gaps = [38, 54, 16];

        $cols = [0 => [], 1 => [], 2 => []];
        foreach ($nodes as $n) {
            $cols[$n['col']][] = $n['id'];
        }

        $flowH = max(330, count($cols[2]) * 20);
        $pxPerEuro = $flowH / $total;
        $colH = [];
        foreach ($cols as $c => $ids) {
            $sumH = 0.0;
            foreach ($ids as $id) $sumH += $nodes[$id]['value'] * $pxPerEuro;
            $colH[$c] = $sumH + max(0, count($ids) - 1) * $gaps[$c];
        }
        $maxH = max($colH);
        $height = (int)ceil($padTop + $maxH + $padBot);

        foreach ($cols as $c => $ids) {
            $curY = $padTop + ($maxH - $colH[$c]) / 2.0;
            foreach ($ids as $id) {
                $h = max(2.0, $nodes[$id]['value'] * $pxPerEuro);
                $nodes[$id]['x'] = $colX[$c];
                $nodes[$id]['w'] = $nodeW;
                $nodes[$id]['y'] = $curY;
                $nodes[$id]['h'] = $h;
                $nodes[$id]['outCursor'] = $curY;
                $nodes[$id]['inCursor'] = $curY;
                $nodes[$id]['labelY'] = $curY + $h / 2.0;
                $curY += $h + $gaps[$c];
            }
        }

        // Non-overlapping right-hand labels
        $rightIds = $cols[2];
        $minGap = 21.0;
        for ($i = 1; $i < count($rightIds); $i++) {
            $prevY = $nodes[$rightIds[$i - 1]]['labelY'];
            if ($nodes[$rightIds[$i]]['labelY'] - $prevY < $minGap) {
                $nodes[$rightIds[$i]]['labelY'] = $prevY + $minGap;
            }
        }
        if (count($rightIds) > 0 && $nodes[end($rightIds)]['labelY'] > ($height - 16)) {
            $nodes[$rightIds[count($rightIds) - 1]]['labelY'] = $height - 16;
            for ($i = count($rightIds) - 2; $i >= 0; $i--) {
                $nextY = $nodes[$rightIds[$i + 1]]['labelY'];
                if ($nextY - $nodes[$rightIds[$i]]['labelY'] < $minGap) {
                    $nodes[$rightIds[$i]]['labelY'] = $nextY - $minGap;
                }
            }
        }

        $defs = '';
        $paths = '';
        foreach ($links as $idx => $l) {
            if ($l['value'] <= 0 || !isset($nodes[$l['source']], $nodes[$l['target']])) continue;
            $src = &$nodes[$l['source']];
            $tgt = &$nodes[$l['target']];
            $th = max(1.5, $l['value'] * $pxPerEuro);
            $y0Top = $src['outCursor'];
            $y0Bot = $y0Top + $th;
            $src['outCursor'] = $y0Bot;
            $y1Top = $tgt['inCursor'];
            $y1Bot = $y1Top + $th;
            $tgt['inCursor'] = $y1Bot;
            unset($src, $tgt);

            $sN = $nodes[$l['source']];
            $tN = $nodes[$l['target']];
            $x0 = $sN['x'] + $sN['w'];
            $x1 = $tN['x'];
            $mx = ($x0 + $x1) / 2.0;
            $d = sprintf('M %.1f,%.1f C %.1f,%.1f %.1f,%.1f %.1f,%.1f L %.1f,%.1f C %.1f,%.1f %.1f,%.1f %.1f,%.1f Z', $x0, $y0Top, $mx, $y0Top, $mx, $y1Top, $x1, $y1Top, $x1, $y1Bot, $mx, $y1Bot, $mx, $y0Bot, $x0, $y0Bot);
            $gid = 'grad-sankey-link-' . $idx;
            $sc = htmlspecialchars($sN['color'], ENT_QUOTES);
            $tc = htmlspecialchars($tN['color'], ENT_QUOTES);
            $defs .= "<linearGradient id=\"{$gid}\" gradientUnits=\"userSpaceOnUse\" x1=\"{$x0}\" y1=\"0\" x2=\"{$x1}\" y2=\"0\"><stop offset=\"0%\" stop-color=\"{$sc}\" stop-opacity=\"0.85\"/><stop offset=\"100%\" stop-color=\"{$tc}\" stop-opacity=\"0.85\"/></linearGradient>";
            $pct = number_format(($l['value'] / $total) * 100, 1);
            $tip = htmlspecialchars("{$sN['label']} → {$tN['label']} : " . Format::currency($l['value']) . " / mois ({$pct}%)", ENT_QUOTES);
            $paths .= "<path class=\"sankey-link\" d=\"{$d}\" fill=\"url(#{$gid})\" fill-opacity=\"0.34\" data-source=\"" . htmlspecialchars($sN['id'], ENT_QUOTES) . "\" data-target=\"" . htmlspecialchars($tN['id'], ENT_QUOTES) . "\" data-tooltip=\"{$tip}\"><title>{$tip}</title></path>";
        }

        $nodeHtml = '';
        foreach ($nodes as $n) {
            $pct = number_format(($n['value'] / $total) * 100, 1);
            $amt = Format::currency($n['value']);
            $tip = htmlspecialchars("{$n['label']} : {$amt} / mois ({$pct}%)", ENT_QUOTES);
            $col = htmlspecialchars($n['color'], ENT_QUOTES);
            $rect = sprintf('<rect class="sankey-node-rect" x="%d" y="%.1f" width="%d" height="%.1f" rx="4" fill="%s"/>', $n['x'], $n['y'], $n['w'], $n['h'], $col);
            $lbl = '';
            if ($n['col'] === 0) {
                $lx = $n['x'] - 10;
                $cy = $n['y'] + $n['h'] / 2.0;
                $lbl = sprintf('<text x="%d" y="%.1f" text-anchor="end" fill="#f8fafc" class="sankey-label-title">%s</text><text x="%d" y="%.1f" text-anchor="end" fill="#cbd5e1" class="sankey-label-value">%s <tspan fill="#94a3b8" class="sankey-label-pct">(%s%%)</tspan></text>', $lx, $cy - 6, htmlspecialchars($n['label']), $lx, $cy + 10, htmlspecialchars($amt), $pct);
            } elseif ($n['col'] === 1) {
                $cx = $n['x'] + $n['w'] / 2.0;
                $ly = $n['y'] - 10;
                $lbl = sprintf('<text x="%.1f" y="%.1f" text-anchor="middle" fill="#f8fafc" class="sankey-label-title">%s</text><text x="%.1f" y="%.1f" text-anchor="middle" fill="#cbd5e1" class="sankey-label-value">%s <tspan fill="#94a3b8" class="sankey-label-pct">(%s%%)</tspan></text>', $cx, $ly - 13, htmlspecialchars($n['label']), $cx, $ly, htmlspecialchars($amt), $pct);
            } else {
                $lx = $n['x'] + $n['w'] + 12;
                $ly = $n['labelY'];
                $cy = $n['y'] + $n['h'] / 2.0;
                $leader = abs($ly - $cy) > 4 ? sprintf('<line x1="%d" y1="%.1f" x2="%d" y2="%.1f" stroke="%s" stroke-opacity="0.4" stroke-width="1"/>', $n['x'] + $n['w'], $cy, $lx - 4, $ly, $col) : '';
                $rawTitle = ($n['icon'] ? $n['icon'] . ' ' : '') . $n['label'];
                $title = mb_strlen($rawTitle) > 36 ? (mb_substr($rawTitle, 0, 35) . '…') : $rawTitle;
                $lbl = $leader . sprintf('<text x="%d" y="%.1f" text-anchor="start" fill="#e2e8f0" class="sankey-label-item"><tspan fill="#e2e8f0" class="sankey-item-name">%s</tspan><tspan fill="#f8fafc" class="sankey-item-val"> • %s</tspan><tspan fill="#94a3b8" class="sankey-label-pct"> (%s%%)</tspan></text>', $lx, $ly + 4, htmlspecialchars($title), htmlspecialchars($amt), $pct);
            }
            $nodeHtml .= '<g class="sankey-node" data-id="' . htmlspecialchars($n['id'], ENT_QUOTES) . '" data-tooltip="' . $tip . '">' . $rect . $lbl . "<title>{$tip}</title></g>";
        }

        return "<svg viewBox=\"0 0 {$width} {$height}\" width=\"100%\" style=\"display:block;width:100%;height:auto;aspect-ratio:{$width}/{$height};overflow:visible;\" class=\"sankey-svg\" role=\"img\" aria-label=\"Diagramme de Sankey des dépenses du foyer\"><defs>{$defs}</defs><g class=\"sankey-links-layer\">{$paths}</g><g class=\"sankey-nodes-layer\">{$nodeHtml}</g></svg>";
    }
}
