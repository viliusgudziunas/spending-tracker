import { z } from "zod";

import {
    ApiBreakdownCategorySchema,
    ApiBreakdownFilterSchema,
    ApiBreakdownSchema,
    ApiCategorySchema,
    ApiFilterSchema,
    ApiPlanGridSchema,
    ApiPlanLineSchema,
    ApiPlanSectionSchema,
    ApiReportCategorySchema,
    ApiReportFilterSchema,
    ApiReportManualFilterSchema,
    ApiReportSchema,
    ApiRuleGroupSchema,
    ApiRuleSchema,
    ApiTransactionSchema,
    RULE_GROUP_OPERATORS,
    RULE_OPERATORS,
    RULE_TYPES,
} from "./schemas";

export const RuleGroupOperatorSchema = z.enum(RULE_GROUP_OPERATORS);
export const RuleTypeSchema = z.enum(RULE_TYPES);
export const RuleOperatorSchema = z.enum(RULE_OPERATORS);

export const RuleSchema = ApiRuleSchema.transform((rule) => ({
    id: rule.id,
    type: RuleTypeSchema.parse(rule.type),
    operator: RuleOperatorSchema.parse(rule.operator),
    value: rule.value,
}));

export const RuleGroupSchema = ApiRuleGroupSchema.transform((ruleGroup) => ({
    id: ruleGroup.id,
    operator: RuleGroupOperatorSchema.parse(ruleGroup.operator),
    rules: ruleGroup.rules.map((rule) => RuleSchema.parse(rule)),
}));

export const FilterSchema = ApiFilterSchema.transform((filter) => ({
    id: filter.id,
    name: filter.name,
    position: filter.position,
    categoryId: filter.category_id,
    ruleGroups: filter.rule_groups.map((ruleGroup) => RuleGroupSchema.parse(ruleGroup)),
}));

export const CategorySchema = ApiCategorySchema.transform((category) => ({
    id: category.id,
    name: category.name,
    position: category.position,
    filters: category.filters.map((filter) => FilterSchema.parse(filter)),
}));

export type Category = z.infer<typeof CategorySchema>;
export type Filter = z.infer<typeof FilterSchema>;
export type RuleGroup = z.infer<typeof RuleGroupSchema>;
export type Rule = z.infer<typeof RuleSchema>;
export type RuleGroupOperator = z.infer<typeof RuleGroupOperatorSchema>;
export type RuleType = z.infer<typeof RuleTypeSchema>;
export type RuleOperator = z.infer<typeof RuleOperatorSchema>;

export const parseApiCategories = (apiCategories: unknown): Category[] => z.array(CategorySchema).parse(apiCategories);

export const parseApiCategory = (category: unknown): Category => CategorySchema.parse(category);

export const parseApiFilter = (apiFilter: unknown): Filter => FilterSchema.parse(apiFilter);

const PlanLineSchema = ApiPlanLineSchema.transform((line) => ({
    id: line.id,
    name: line.name,
    position: line.position,
    isArchived: line.is_archived,
    fixedAmountCents: line.fixed_amount === null ? null : Number(line.fixed_amount.replace(".", "")),
}));

const PlanSectionSchema = ApiPlanSectionSchema.transform((section) => ({
    id: section.id,
    name: section.name,
    position: section.position,
    isIncome: section.is_income,
    lines: section.lines.map((line) => PlanLineSchema.parse(line)),
}));

export type PlanLine = z.infer<typeof PlanLineSchema>;
export type PlanSection = z.infer<typeof PlanSectionSchema>;

const PlanGridSchema = ApiPlanGridSchema.transform((grid) => ({
    months: grid.months,
    lockedMonths: grid.locked_months,
    sections: grid.sections.map((section) => ({
        id: section.id,
        name: section.name,
        position: section.position,
        isIncome: section.is_income,
        lines: section.lines.map((line) => ({
            ...PlanLineSchema.parse(line),
            amounts: Object.fromEntries(
                Object.entries(line.amounts).map(([month, cell]) => [
                    month,
                    {
                        amountCents: cell.amount === null ? null : Number(cell.amount.replace(".", "")),
                        isOverride: cell.is_override,
                    },
                ]),
            ),
        })),
        totalsCents: Object.fromEntries(
            Object.entries(section.totals).map(([month, amount]) => [month, Number(amount.replace(".", ""))]),
        ),
    })),
}));

export type PlanGrid = z.infer<typeof PlanGridSchema>;
export type PlanGridSection = PlanGrid["sections"][number];
export type PlanGridLine = PlanGridSection["lines"][number];

export function parseApiPlanLine(apiLine: unknown): PlanLine {
    return PlanLineSchema.parse(apiLine);
}

export function parseApiPlanGrid(apiGrid: unknown): PlanGrid {
    return PlanGridSchema.parse(apiGrid);
}

export const parseApiPlanSection = (apiSection: unknown): PlanSection => PlanSectionSchema.parse(apiSection);

export const ReportSchema = z.object({
    id: z.string(),
    name: z.string(),
    month: z.string().nullable(),
});

export const ReportTransactionSchema = ApiTransactionSchema.transform((transaction) => ({
    id: transaction.id,
    type: transaction.type,
    product: transaction.product,
    description: transaction.description,
    startedDate: transaction.started_date,
    completedDate: transaction.completed_date,
    amount: -transaction.amount,
    fee: transaction.fee,
    currency: transaction.currency,
    state: transaction.state,
    balance: transaction.balance,
    source: transaction.source,
}));

export const ReportFilterSchema = ApiReportFilterSchema.transform((filter) => ({
    id: filter.id,
    name: filter.name,
    ruleFilterId: filter.rule_filter_id ?? undefined,
    isManual: filter.is_manual,
    amount: String(-Number(filter.amount)),
    transactions: filter.transactions.map((transaction) => ReportTransactionSchema.parse(transaction)),
}));

export const ReportCategorySchema = ApiReportCategorySchema.transform((category) => ({
    id: category.id,
    name: category.name,
    filters: category.filters.map((filter) => ReportFilterSchema.parse(filter)),
}));

export const ReportFullSchema = ApiReportSchema.transform((report) => ({
    id: report.id,
    name: report.name,
    month: report.month,
    categories: report.categories.map((category) => ReportCategorySchema.parse(category)),
    unidentifiedTransactions: report.unidentified_transactions.map((transaction) =>
        ReportTransactionSchema.parse(transaction),
    ),
}));

export const ReportManualFilterSchema = ApiReportManualFilterSchema.transform((filter) => ({
    id: filter.id,
    name: filter.name,
    categoryId: filter.category_id,
    position: filter.position,
}));

export type Report = z.infer<typeof ReportSchema>;
export type ReportFull = z.infer<typeof ReportFullSchema>;
export type ReportCategory = z.infer<typeof ReportCategorySchema>;
export type ReportFilter = z.infer<typeof ReportFilterSchema>;
export type ReportManualFilter = z.infer<typeof ReportManualFilterSchema>;
export type Transaction = z.infer<typeof ReportTransactionSchema>;
export type TransactionSource = Transaction["source"];

export const parseApiReports = (apiReports: unknown): Report[] => z.array(ReportSchema).parse(apiReports);

export const parseApiReport = (apiReport: unknown): ReportFull => ReportFullSchema.parse(apiReport);
export const parseApiReportManualFilter = (apiFilter: unknown): ReportManualFilter =>
    ReportManualFilterSchema.parse(apiFilter);

function flipAmountMap(amounts: Record<string, string>): Record<string, string> {
    return Object.fromEntries(Object.entries(amounts).map(([month, amount]) => [month, String(-Number(amount))]));
}

export const BreakdownFilterSchema = ApiBreakdownFilterSchema.transform((filter) => ({
    key: filter.key,
    name: filter.name,
    position: filter.position,
    amounts: flipAmountMap(filter.amounts),
}));

export const BreakdownCategorySchema = ApiBreakdownCategorySchema.transform((category) => ({
    id: category.id,
    name: category.name,
    position: category.position,
    amounts: flipAmountMap(category.amounts),
    filters: category.filters.map((filter) => BreakdownFilterSchema.parse(filter)),
}));

export const BreakdownSchema = ApiBreakdownSchema.transform((breakdown) => ({
    months: breakdown.months,
    categories: breakdown.categories.map((category) => BreakdownCategorySchema.parse(category)),
    unidentified: {
        amounts: flipAmountMap(breakdown.unidentified.amounts),
    },
}));

export type Breakdown = z.infer<typeof BreakdownSchema>;
export type BreakdownCategory = z.infer<typeof BreakdownCategorySchema>;
export type BreakdownFilter = z.infer<typeof BreakdownFilterSchema>;

export function parseApiBreakdown(apiBreakdown: unknown): Breakdown {
    return BreakdownSchema.parse(apiBreakdown);
}
