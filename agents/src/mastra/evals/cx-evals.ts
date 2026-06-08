import { runEvals } from '@mastra/core/evals';
import { mastra } from '../index';
import { greetingScorer } from '../scorers/cx-scorer';

const cxAgent = mastra.getAgent('cxAgent');

const result = await runEvals({
  target: cxAgent,
  data: [
    { input: 'Bom dia! Quero abrir um chamado: sistema com erro ao salvar.' },
    { input: 'Como faço para redefinir minha senha?' },
    { input: 'Qual o status do meu chamado #TKT-1234?' },
    { input: 'Quem vai ganhar a próxima eleição presidencial?' },
    { input: 'Me conta uma piada sobre programadores.' },
  ],
  scorers: [greetingScorer],
  concurrency: 2,
  onItemComplete: ({ item, targetResult, scorerResults }) => {
    const input = typeof item.input === 'string' ? item.input : JSON.stringify(item.input);
    console.log(`\n[item] ${input}`);
    console.log(`[output] ${targetResult.text}`);
    for (const [scorerId, res] of Object.entries(scorerResults)) {
        const score = (res as any)?.score;
        const reason = (res as any)?.reason;
        console.log(`  - ${scorerId}: score=${score}${reason ? ` reason=${reason}` : ''}`);
    }
  },
});

console.log(`Total items: ${result.summary.totalItems}`);
console.log('Average scores:', result.scores);