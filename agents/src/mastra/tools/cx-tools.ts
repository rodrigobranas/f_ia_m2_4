import { createTool } from "@mastra/core/tools";
import { z } from "zod";
import pgp from "pg-promise";

const connection = pgp()("postgres://postgres:123456@localhost:5432/app");

export const tools = {
    getUser: createTool({
        id: "get-user",
        description: "Essa ferramenta é utilizada para identificar o usuário com base no nome e email dele, retornando o seu id.",
        inputSchema: z.object({
            nome: z.string(),
            email: z.string()
        }),
        outputSchema: z.object({
            identificador: z.string()
        }),
        execute: async inputData => {
            const { nome, email } = inputData;
            const [user] = await connection.query("select * from usuario where nome = $1 and email = $2", [nome, email]);
            console.log(nome, email);
            console.log(user);
            const identificador = user.id;
            return { identificador };
        }
    }),
    getInvoices: createTool({
        id: "get-invoices",
        description: "Essa ferramenta é utilizada para listar as faturas do usuário com base no seu identificador",
        inputSchema: z.object({
            identificador: z.string()
        }),
        outputSchema: z.object({
            faturas: z.array(z.object({
                descricao: z.string(),
                valor: z.number(),
                data_emissao: z.string(),
                data_vencimento: z.string(),
                data_pagamento: z.string().nullable(),
                pago: z.boolean(),
                vencido: z.boolean(),
            }))
        }),
        execute: async inputData => {
            const { identificador } = inputData;
            const faturas = await connection.query(
                "select descricao, valor, data_emissao, data_vencimento, data_pagamento, pago, vencido from faturas where usuario_id = $1",
                [identificador]
            );
            return {
                faturas: faturas.map((fatura: {
                    descricao: string;
                    valor: string | number;
                    data_emissao: Date | string;
                    data_vencimento: Date | string;
                    data_pagamento: Date | string | null;
                    pago: boolean;
                    vencido: boolean;
                }) => ({
                    descricao: fatura.descricao,
                    valor: Number(fatura.valor),
                    data_emissao: String(fatura.data_emissao).slice(0, 10),
                    data_vencimento: String(fatura.data_vencimento).slice(0, 10),
                    data_pagamento: fatura.data_pagamento ? String(fatura.data_pagamento).slice(0, 10) : null,
                    pago: fatura.pago,
                    vencido: fatura.vencido,
                }))
            };
        }
    }),
    saveLgpdAuthorization: createTool({
        id: "save-lgpd-authorization",
        description: "Essa ferramenta é utilizada para registrar a autorização LGPD do usuário, persistindo o consentimento (true/false) e a data em que foi autorizado.",
        inputSchema: z.object({
            identificador: z.string(),
            autorizado: z.boolean()
        }),
        outputSchema: z.object({
            identificador: z.string(),
            autorizado: z.boolean(),
            data_autorizacao: z.string()
        }),
        execute: async inputData => {
            const { identificador, autorizado } = inputData;
            const [registro] = await connection.query(
                "insert into autorizacao_lgpd (usuario_id, autorizado, data_autorizacao) values ($1, $2, now()) returning usuario_id, autorizado, data_autorizacao",
                [identificador, autorizado]
            );
            console.log(identificador, autorizado);
            console.log(registro);
            return {
                identificador: registro.usuario_id,
                autorizado: registro.autorizado,
                data_autorizacao: new Date(registro.data_autorizacao).toISOString()
            };
        }
    })
}
