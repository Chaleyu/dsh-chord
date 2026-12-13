#!/usr/bin/env node
import { probeCodex } from './codex/provider.js';
import { agyDriver } from './drivers/agy.js';
import { runAgyDoctor } from './doctor.js';

function printHelp(): void {
  console.log(`dsh-chord — Local providers for DeepSeek Harness / 本地提供方

Usage:
  dsh-chord doctor [--all] [--json] [--agy-path <path>]
  dsh-chord --help

Commands:
  --all     Check Antigravity ACP and native Codex / 检查 Antigravity 和原生 Codex
  doctor    Check agy, subscription tier, ACP capabilities and available models
            检查 agy、订阅等级、ACP 能力和可用模型
`);
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  if (args.includes('--help') || args.includes('-h')) {
    printHelp();
    return;
  }

  const command = args[0] && !args[0].startsWith('-') ? args[0] : 'doctor';
  if (command !== 'doctor') {
    console.error(`Unknown command: ${command}`);
    printHelp();
    process.exitCode = 1;
    return;
  }

  const jsonMode = args.includes('--json');
  const pathFlagIdx = args.indexOf('--agy-path');
  const agyPath = pathFlagIdx >= 0 ? args[pathFlagIdx + 1] : undefined;

  if (args.includes('--all')) {
    const reports = await Promise.all([agyDriver.id, 'codex'].map(async id => {
      try {
        if (id === 'codex') return { id, ...await probeCodex(), error: undefined };
        const { agyPath: binaryPath, agyVersion: version, ...report } = await runAgyDoctor({ agyPath });
        return { id, binaryPath, version, ...report };
      } catch (error) {
        return { id, ok: false, rawModelCount: 0, error: String(error) };
      }
    }));
    const zh = /^zh/i.test(process.env.LC_ALL || process.env.LC_MESSAGES || process.env.LANG || '');
    if (jsonMode) console.log(JSON.stringify(reports, null, 2));
    else for (const report of reports) {
      const status = report.ok ? (zh ? '正常' : 'OK') : (zh ? '失败' : 'FAILED');
      console.log(report.id, status, report.rawModelCount, report.error ?? '');
    }
    if (reports.some(report => !report.ok)) process.exitCode = 1;
    return;
  }

  const report = await runAgyDoctor({ agyPath });
  if (jsonMode) {
    console.log(JSON.stringify(report, null, 2));
    if (!report.ok) process.exitCode = 1;
    return;
  }

  console.log('=== dsh-chord Doctor ===');
  console.log(`Status:             ${report.ok ? 'OK' : 'FAILED'}`);
  console.log(`Official agy path:  ${report.agyPath ?? '(not found)'}`);
  if (report.agyVersion) {
    console.log(`agy version:        ${report.agyVersion}`);
  }
  console.log(
    `State directory:    ${report.stateDir} (${report.stateDirWritable ? 'writable' : 'NOT WRITABLE'})`,
  );
  if (report.tier?.name) {
    console.log(`Subscription tier:  ${report.tier.name} (${report.tier.id ?? 'n/a'})`);
  }
  if (report.capabilities) {
    console.log(
      `ACP capabilities:   v${report.protocolVersion} | image=${report.capabilities.image} | loadSession=${report.capabilities.loadSession} | systemPrompt.append=${report.capabilities.systemPromptAppend}`,
    );
  }
  if (report.familyModels.length > 0) {
    console.log(
      `\nDiscovered ${report.familyModels.length} model routes (${report.rawModelCount} raw variants):`,
    );
    for (const m of report.familyModels) {
      const efforts =
        m.efforts.length > 0
          ? ` [efforts: ${m.efforts.join(', ')}; default=${m.defaultEffort}]`
          : '';
      console.log(`  - ${m.id} (${m.name})${efforts}`);
    }
  }
  if (report.error) {
    console.error(`\nError: ${report.error}`);
    process.exitCode = 1;
  }
}

void main();
