import { createScorer } from "@mastra/core/evals";
import { getAssistantMessageFromRunOutput } from "@mastra/evals/scorers/utils";

export const greetingScorer = createScorer({
    id: "cx-scorer",
    name: "CX Scorer",
    description: "Verifica se o agente está saudando o cliente de forma adequada"
}).preprocess(({ run }) => {
    const assistantText = getAssistantMessageFromRunOutput(run.output) || "";
    return { assistantText };
}).generateScore(({ results }) => {
    const text = results.preprocessStepResult.assistantText;
    return text.toLowerCase().includes("bom dia") ? 1 : 0;
}).generateReason(({ score }) => {
    return score === 1 ? 'Resposta contém uma saudação adequada' : 'Resposta não contém a saudação'
});
