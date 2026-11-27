import { type ReactNode, useState } from "react";

import { type PlanGridLine, type PlanLine } from "@/clients/backendClient/responseParsers";

import EditPlanLineForm from "./EditPlanLineForm";
import PlanAmountCell from "./PlanAmountCell";

interface PlanLineCellsProps {
    sectionId: string;
    line: PlanGridLine;
    months: string[];
    disabled: boolean;
}

interface PlanLineRowProps extends PlanLineCellsProps {
    index: number;
    lineCount: number;
    onMove: (lineId: string, targetIndex: number) => void;
    onArchive: (line: PlanLine) => void;
}

export default function PlanLineRow({
    sectionId,
    line,
    months,
    index,
    lineCount,
    disabled,
    onMove,
    onArchive,
}: PlanLineRowProps): JSX.Element {
    const [isEditing, setIsEditing] = useState(false);

    return (
        <PlanLineCells sectionId={sectionId} line={line} months={months} disabled={disabled || isEditing}>
            {isEditing ? (
                <div className="@xl/plan:sticky left-0 z-10 bg-white px-3 py-2">
                    <EditPlanLineForm
                        sectionId={sectionId}
                        line={line}
                        disabled={disabled}
                        onClose={() => setIsEditing(false)}
                    />
                </div>
            ) : (
                <div className="@xl/plan:sticky left-0 z-10 flex flex-wrap items-center gap-2 bg-white px-3 py-2">
                    <span className="min-w-24 flex-1 break-words">{line.name}</span>
                    <div className="flex shrink-0 items-center gap-1">
                        <button
                            type="button"
                            onClick={() => onMove(line.id, index - 1)}
                            disabled={index === 0 || disabled}
                            aria-label={`Move row ${line.name} up`}
                            className="rounded-md border border-slate-300 px-2 py-1 text-xs text-slate-600 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                            ↑
                        </button>
                        <button
                            type="button"
                            onClick={() => onMove(line.id, index + 1)}
                            disabled={index === lineCount - 1 || disabled}
                            aria-label={`Move row ${line.name} down`}
                            className="rounded-md border border-slate-300 px-2 py-1 text-xs text-slate-600 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                            ↓
                        </button>
                        <button
                            type="button"
                            onClick={() => setIsEditing(true)}
                            disabled={disabled}
                            aria-label={`Edit row ${line.name}`}
                            className="rounded-md border border-slate-300 px-2 py-1 text-xs text-slate-600 hover:bg-slate-50 disabled:opacity-40"
                        >
                            Edit
                        </button>
                        <button
                            type="button"
                            onClick={() => onArchive(line)}
                            disabled={disabled}
                            aria-label={`Archive row ${line.name}`}
                            className="rounded-md border border-slate-300 px-2 py-1 text-xs hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                            Archive
                        </button>
                    </div>
                </div>
            )}
        </PlanLineCells>
    );
}

export function ArchivedPlanLineRow(props: PlanLineCellsProps): JSX.Element {
    return (
        <PlanLineCells {...props}>
            <span className="@xl/plan:sticky left-0 z-10 bg-slate-50 px-3 py-2 text-slate-600">{props.line.name}</span>
        </PlanLineCells>
    );
}

function PlanLineCells({
    sectionId,
    line,
    months,
    disabled,
    children,
}: PlanLineCellsProps & { children: ReactNode }): JSX.Element {
    return (
        <li className="col-span-full grid grid-cols-subgrid border-b border-slate-100 text-sm text-slate-700">
            {children}
            {months.map((month) => (
                <PlanAmountCell
                    key={month}
                    sectionId={sectionId}
                    lineId={line.id}
                    label={`${line.name} ${month}`}
                    month={month}
                    cell={line.amounts[month]}
                    disabled={disabled}
                />
            ))}
        </li>
    );
}
