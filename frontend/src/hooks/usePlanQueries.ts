import {
    keepPreviousData,
    useIsFetching,
    useIsMutating,
    useMutation,
    type UseMutationResult,
    useQuery,
    useQueryClient,
    type UseQueryResult,
} from "@tanstack/react-query";
import { createContext } from "react";

import { type PlanGrid, type PlanLine, type PlanSection } from "@/clients/backendClient/responseParsers";
import {
    type CreatePlanLinePayload,
    type CreatePlanSectionPayload,
    type MovePlanLinePayload,
    type SetPlanValuePayload,
    type UpdatePlanLinePayload,
    type UpdatePlanSectionPayload,
} from "@/clients/backendClient/types";
import { client } from "@/shared/stores/client";
import { type PlanMonthRange } from "@/shared/utils/planMonthRange";

export const PLAN_QUERY_KEY = ["plan"] as const;
export const LockedPlanMonthsContext = createContext<readonly string[]>([]);
export const PlanGridLoadErrorContext = createContext(false);
const PLAN_LINE_UPDATE_MUTATION_KEY = ["plan", "line", "update"] as const;

export function usePlanQuery(range: PlanMonthRange): UseQueryResult<PlanGrid> {
    return useQuery({
        queryKey: [...PLAN_QUERY_KEY, range.from, range.to],
        queryFn: () => client.fetchPlan(range),
        placeholderData: keepPreviousData,
    });
}

export function useIsPlanPending(): boolean {
    const fetching = useIsFetching({ queryKey: PLAN_QUERY_KEY });
    const saving = useIsMutating({ mutationKey: PLAN_QUERY_KEY });
    return fetching > 0 || saving > 0;
}

function useRefreshPlan(): () => Promise<void> {
    const queryClient = useQueryClient();
    return () => queryClient.invalidateQueries({ queryKey: PLAN_QUERY_KEY });
}

export function useLockPlanMonthMutation(): UseMutationResult<void, Error, string> {
    const refreshPlan = useRefreshPlan();
    return useMutation({
        mutationKey: PLAN_QUERY_KEY,
        mutationFn: (month: string) => client.lockPlanMonth(month),
        onSuccess: refreshPlan,
    });
}

export function useArchivePlanLineMutation(sectionId: string): UseMutationResult<void, Error, string> {
    const refreshPlan = useRefreshPlan();
    return useMutation({
        mutationKey: [...PLAN_LINE_UPDATE_MUTATION_KEY, sectionId],
        mutationFn: (lineId: string) => client.archivePlanLine(lineId),
        onSuccess: refreshPlan,
    });
}

interface CreatePlanLineVariables {
    sectionId: string;
    payload: CreatePlanLinePayload;
}

export function useCreatePlanLineMutation(): UseMutationResult<PlanLine, Error, CreatePlanLineVariables> {
    const refreshPlan = useRefreshPlan();

    return useMutation({
        mutationKey: PLAN_QUERY_KEY,
        mutationFn: ({ sectionId, payload }: CreatePlanLineVariables) => client.createPlanLine(sectionId, payload),
        onSuccess: refreshPlan,
    });
}

interface UpdatePlanLineVariables {
    lineId: string;
    payload: UpdatePlanLinePayload;
}

export function useIsPlanSectionSaving(sectionId: string): boolean {
    return useIsMutating({ mutationKey: [...PLAN_LINE_UPDATE_MUTATION_KEY, sectionId] }) > 0;
}

export function useUpdatePlanLineMutation(
    sectionId: string,
): UseMutationResult<PlanLine, Error, UpdatePlanLineVariables> {
    const refreshPlan = useRefreshPlan();

    return useMutation({
        mutationKey: [...PLAN_LINE_UPDATE_MUTATION_KEY, sectionId],
        mutationFn: ({ lineId, payload }: UpdatePlanLineVariables) => client.updatePlanLine(lineId, payload),
        onSuccess: refreshPlan,
    });
}

interface PlanValueVariables {
    lineId: string;
    month: string;
}

interface SetPlanValueVariables extends PlanValueVariables {
    payload: SetPlanValuePayload;
}

export function useSetPlanValueMutation(sectionId: string): UseMutationResult<void, Error, SetPlanValueVariables> {
    const refreshPlan = useRefreshPlan();

    return useMutation({
        mutationKey: [...PLAN_LINE_UPDATE_MUTATION_KEY, sectionId],
        mutationFn: ({ lineId, month, payload }: SetPlanValueVariables) => client.setPlanValue(lineId, month, payload),
        onSuccess: refreshPlan,
    });
}

export function useDeletePlanValueMutation(sectionId: string): UseMutationResult<void, Error, PlanValueVariables> {
    const refreshPlan = useRefreshPlan();

    return useMutation({
        mutationKey: [...PLAN_LINE_UPDATE_MUTATION_KEY, sectionId],
        mutationFn: ({ lineId, month }: PlanValueVariables) => client.deletePlanValue(lineId, month),
        onSuccess: refreshPlan,
    });
}

interface MovePlanLineVariables {
    lineId: string;
    payload: MovePlanLinePayload;
}

export function useMovePlanLineMutation(): UseMutationResult<PlanLine, Error, MovePlanLineVariables> {
    const refreshPlan = useRefreshPlan();

    return useMutation({
        mutationKey: PLAN_QUERY_KEY,
        mutationFn: ({ lineId, payload }: MovePlanLineVariables) => client.movePlanLine(lineId, payload),
        onSuccess: refreshPlan,
    });
}

export function useCreatePlanSectionMutation(): UseMutationResult<PlanSection, Error, CreatePlanSectionPayload> {
    const refreshPlan = useRefreshPlan();

    return useMutation({
        mutationKey: PLAN_QUERY_KEY,
        mutationFn: async (payload: CreatePlanSectionPayload) => await client.createPlanSection(payload),
        onSuccess: refreshPlan,
    });
}

interface UpdatePlanSectionVariables {
    sectionId: string;
    payload: UpdatePlanSectionPayload;
}

export function useUpdatePlanSectionMutation(): UseMutationResult<PlanSection, Error, UpdatePlanSectionVariables> {
    const refreshPlan = useRefreshPlan();

    return useMutation({
        mutationKey: PLAN_QUERY_KEY,
        mutationFn: async ({ sectionId, payload }: UpdatePlanSectionVariables) =>
            await client.updatePlanSection(sectionId, payload),
        onSuccess: refreshPlan,
    });
}

export function useDeletePlanSectionMutation(): UseMutationResult<void, Error, string> {
    const refreshPlan = useRefreshPlan();

    return useMutation({
        mutationKey: PLAN_QUERY_KEY,
        mutationFn: async (sectionId: string) => await client.deletePlanSection(sectionId),
        onSuccess: refreshPlan,
    });
}
