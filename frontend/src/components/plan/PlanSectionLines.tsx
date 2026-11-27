import { useState } from "react";

import { type PlanGridLine, type PlanGridSection, type PlanLine } from "@/clients/backendClient/responseParsers";
import {
    useArchivePlanLineMutation,
    useCreatePlanLineMutation,
    useIsPlanSectionSaving,
    useMovePlanLineMutation,
} from "@/hooks/usePlanQueries";

import CreatePlanLineForm from "./CreatePlanLineForm";
import PlanLineRow, { ArchivedPlanLineRow } from "./PlanLineRow";

const EUR_FORMAT = new Intl.NumberFormat("en-IE", { style: "currency", currency: "EUR" });

export default function PlanSectionLines({
    section,
    months,
}: {
    section: PlanGridSection;
    months: string[];
}): JSX.Element {
    const [isCreating, setIsCreating] = useState(false);
    const createMutation = useCreatePlanLineMutation();
    const moveMutation = useMovePlanLineMutation();
    const archiveMutation = useArchivePlanLineMutation(section.id);
    const isSaving = useIsPlanSectionSaving(section.id);
    const isPending = createMutation.isPending || moveMutation.isPending || isSaving;
    const rowError = moveMutation.error ?? archiveMutation.error;

    const activeLines = section.lines.filter((line) => !line.isArchived);
    const archivedLines = section.lines.filter((line) => line.isArchived);

    function handleMove(lineId: string, targetIndex: number): void {
        const target = activeLines[targetIndex];
        if (isPending || !target) return;
        archiveMutation.reset();
        moveMutation.mutate({ lineId, payload: { position: target.position } });
    }

    function handleArchive(line: PlanLine): void {
        if (isPending) return;
        const message = `Archive "${line.name}"? Its recurring default will be cleared. Saved monthly amounts will still count toward totals.`;
        if (!window.confirm(message)) return;
        moveMutation.reset();
        archiveMutation.mutate(line.id);
    }

    function closeForm(): void {
        setIsCreating(false);
        createMutation.reset();
    }

    function handleCreate(name: string): void {
        const trimmedName = name.trim();
        if (trimmedName === "" || isPending) return;
        createMutation.mutate({ sectionId: section.id, payload: { name: trimmedName } }, { onSuccess: closeForm });
    }

    return (
        <div className="col-span-full grid grid-cols-subgrid">
            <ul
                aria-label={`Rows in ${section.name}`}
                className="col-span-full m-0 grid grid-cols-subgrid list-none p-0"
            >
                {activeLines.map((line, index) => (
                    <PlanLineRow
                        key={line.id}
                        sectionId={section.id}
                        line={line}
                        months={months}
                        index={index}
                        lineCount={activeLines.length}
                        disabled={isPending}
                        onMove={handleMove}
                        onArchive={handleArchive}
                    />
                ))}
            </ul>
            {isCreating || rowError !== null || createMutation.error !== null ? (
                <div className="@xl/plan:sticky left-0 z-10 col-start-1 bg-white px-3 py-2">
                    {rowError !== null ? (
                        <p role="alert" className="mb-0 mt-2 text-sm text-red-600">
                            {rowError.message}
                        </p>
                    ) : null}
                    {isCreating ? (
                        <CreatePlanLineForm
                            sectionName={section.name}
                            isPending={isPending}
                            isCreatePending={createMutation.isPending}
                            onSubmit={handleCreate}
                            onCancel={closeForm}
                        />
                    ) : null}
                    {createMutation.error !== null ? (
                        <p role="alert" className="mb-0 mt-2 text-sm text-red-600">
                            {createMutation.error.message}
                        </p>
                    ) : null}
                </div>
            ) : null}
            {archivedLines.length > 0 ? (
                <ArchivedPlanLines sectionId={section.id} lines={archivedLines} months={months} disabled={isPending} />
            ) : null}
            <div className="col-span-full grid grid-cols-subgrid border-y border-slate-200 bg-slate-50 text-sm font-semibold text-slate-700">
                <div className="@xl/plan:sticky left-0 z-10 flex items-center justify-between gap-2 bg-slate-50 px-3 py-2">
                    <span>Monthly total</span>
                    {!isCreating ? (
                        <button
                            type="button"
                            onClick={() => setIsCreating(true)}
                            disabled={isPending}
                            aria-label={`Add row to ${section.name}`}
                            className="shrink-0 rounded px-1 text-xs font-normal text-slate-500 hover:text-blue-600 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-500 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                            + Add row
                        </button>
                    ) : null}
                </div>
                {months.map((month) => (
                    <span
                        key={month}
                        aria-label={`${section.name} total ${month}`}
                        className="border-l border-slate-200 px-3 py-2 text-right tabular-nums"
                    >
                        {EUR_FORMAT.format(section.totalsCents[month] / 100)}
                    </span>
                ))}
            </div>
        </div>
    );
}

function ArchivedPlanLines({
    sectionId,
    lines,
    months,
    disabled,
}: {
    sectionId: string;
    lines: PlanGridLine[];
    months: string[];
    disabled: boolean;
}): JSX.Element {
    const [expanded, setExpanded] = useState(false);

    return (
        <div className="col-span-full grid grid-cols-subgrid border-t border-dashed border-slate-300 bg-slate-50">
            <button
                type="button"
                aria-expanded={expanded}
                onClick={() => setExpanded(!expanded)}
                className="@xl/plan:sticky left-0 col-start-1 justify-self-start rounded px-3 py-2 text-sm font-medium text-slate-600 hover:text-slate-900"
            >
                <span aria-hidden="true">{expanded ? "▾" : "▸"} </span>
                Archived rows ({lines.length})
            </button>
            {expanded ? (
                <ul aria-label="Archived rows" className="col-span-full m-0 grid grid-cols-subgrid list-none p-0">
                    {lines.map((line) => (
                        <ArchivedPlanLineRow
                            key={line.id}
                            sectionId={sectionId}
                            line={line}
                            months={months}
                            disabled={disabled}
                        />
                    ))}
                </ul>
            ) : null}
        </div>
    );
}
