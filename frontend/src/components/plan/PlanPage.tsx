import { type ReactNode, useContext, useState } from "react";

import { type PlanGrid, type PlanGridSection } from "@/clients/backendClient/responseParsers";
import {
    LockedPlanMonthsContext,
    PlanGridLoadErrorContext,
    useIsPlanPending,
    useLockPlanMonthMutation,
} from "@/hooks/usePlanQueries";
import usePlanSectionsState from "@/hooks/usePlanSectionsState";
import { getInitialPlanMonthRange, type PlanMonthRange } from "@/shared/utils/planMonthRange";

import CreateSectionForm from "./CreateSectionForm";
import PlanMonthRangeForm from "./PlanMonthRangeForm";
import PlanSectionLines from "./PlanSectionLines";
import RenameSectionForm from "./RenameSectionForm";
import SectionRow from "./SectionRow";

const PLAN_MONTH_RANGE_STORAGE_KEY = "app:plan:month-range";

function readStoredPlanMonthRange(): PlanMonthRange {
    const today = new Date();
    try {
        return getInitialPlanMonthRange(today, window.localStorage.getItem(PLAN_MONTH_RANGE_STORAGE_KEY));
    } catch {
        return getInitialPlanMonthRange(today);
    }
}

export default function PlanPage(): JSX.Element {
    const [range, setRange] = useState(readStoredPlanMonthRange);
    const isPending = useIsPlanPending();

    function applyRange(nextRange: PlanMonthRange): void {
        setRange(nextRange);
        try {
            window.localStorage.setItem(PLAN_MONTH_RANGE_STORAGE_KEY, JSON.stringify(nextRange));
        } catch {
            // Applying a range still works when browser storage is unavailable.
        }
    }

    return (
        <main className="flex min-w-0 flex-col gap-4">
            <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
                <h1 className="m-0 text-2xl font-semibold text-slate-900">Plan</h1>
                <p className="mb-0 mt-1 text-sm text-slate-500">
                    Arrange sections in the order money should flow through your monthly plan.
                </p>
                <PlanMonthRangeForm range={range} isPending={isPending} onApply={applyRange} />
            </section>
            <PlanSections range={range} />
        </main>
    );
}

type PlanSectionsState = ReturnType<typeof usePlanSectionsState>;

function PlanSections({ range }: { range: PlanMonthRange }): JSX.Element | null {
    const state = usePlanSectionsState(range);
    const { plan: fetchedPlan, isLoading, isError, isFetching, retryPlan, mutationError } = state;
    const [lastPlan, setLastPlan] = useState<PlanGrid>();
    if (fetchedPlan !== undefined && fetchedPlan !== lastPlan) {
        setLastPlan(fetchedPlan);
    }
    const plan = fetchedPlan ?? lastPlan;

    if (isLoading && plan === undefined) {
        return (
            <div className="flex items-center justify-center rounded-xl border border-slate-200 bg-white p-8 shadow-sm">
                <p className="m-0 text-sm text-slate-400">Loading plan...</p>
            </div>
        );
    }

    const loadError = isError ? (
        <PlanLoadError
            message={
                plan === undefined
                    ? "Failed to load plan."
                    : "Failed to load the selected months. Showing the last loaded range."
            }
            isFetching={isFetching}
            onRetry={retryPlan}
        />
    ) : null;

    if (plan === undefined) return loadError;

    return (
        <PlanGridLoadErrorContext.Provider value={isError}>
            {loadError}
            {mutationError !== null ? (
                <div className="rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-700 shadow-sm">
                    {mutationError.message}
                </div>
            ) : null}

            <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
                <h2 className="m-0 text-lg font-semibold text-slate-900">Sections</h2>

                <LockedPlanMonthsContext.Provider value={plan.lockedMonths}>
                    <PlanAmountsGrid plan={plan} state={state} />
                </LockedPlanMonthsContext.Provider>
                <AddPlanSection state={state} />
            </section>
        </PlanGridLoadErrorContext.Provider>
    );
}

function PlanLoadError({
    message,
    isFetching,
    onRetry,
}: {
    message: string;
    isFetching: boolean;
    onRetry: () => void;
}): JSX.Element {
    return (
        <div role="alert" className="rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-700">
            <p className="m-0">{message}</p>
            <button
                type="button"
                onClick={onRetry}
                disabled={isFetching}
                className="mt-2 rounded-md border border-red-300 px-3 py-1.5 font-medium disabled:opacity-50"
            >
                Retry
            </button>
        </div>
    );
}

function PlanAmountsGrid({ plan, state }: { plan: PlanGrid; state: PlanSectionsState }): JSX.Element {
    const { sections, months } = plan;
    return (
        <div
            className="@container/plan my-5 overflow-x-auto rounded-lg border border-slate-200"
            role="region"
            aria-label="Plan amounts"
            tabIndex={0}
        >
            <div
                className="grid min-w-max"
                style={{ gridTemplateColumns: `minmax(20rem, 1fr) repeat(${months.length}, 10rem)` }}
            >
                <PlanMonthHeaders months={months} lockedMonths={plan.lockedMonths} />
                <ol className="col-span-full m-0 grid grid-cols-subgrid list-none p-0">
                    {sections.length === 0 ? (
                        <li className="col-start-1 px-3 py-4 text-sm text-slate-500">No plan sections yet.</li>
                    ) : null}
                    {sections.map((section, index) => (
                        <PlanSectionItem
                            key={section.id}
                            section={section}
                            months={months}
                            index={index}
                            sectionCount={sections.length}
                            state={state}
                        />
                    ))}
                </ol>
            </div>
        </div>
    );
}

function PlanSectionItem({
    section,
    months,
    index,
    sectionCount,
    state,
}: {
    section: PlanGridSection;
    months: string[];
    index: number;
    sectionCount: number;
    state: PlanSectionsState;
}): JSX.Element {
    return (
        <li className="col-span-full grid grid-cols-subgrid">
            <div className="col-span-full grid grid-cols-subgrid border-y border-slate-200 bg-slate-50">
                <div className="@xl/plan:sticky left-0 z-10 flex min-h-12 flex-wrap items-center gap-3 bg-slate-50 px-3 py-2">
                    <span className="w-6 shrink-0 text-center text-xs font-medium text-slate-400">
                        {section.position}
                    </span>
                    {state.editingId === section.id ? (
                        <RenameSectionForm
                            section={section}
                            isPending={state.isUpdatePending}
                            onSubmit={(name) => state.handleRename(section, name)}
                            onCancel={state.cancelEditing}
                        />
                    ) : (
                        <SectionRow
                            section={section}
                            isFirst={index === 0}
                            isLast={index === sectionCount - 1}
                            isUpdatePending={state.isUpdatePending}
                            isDeletePending={state.isDeletePending}
                            onStartEditing={state.handleStartEditing}
                            onMove={state.handleMove}
                            onDelete={state.handleDelete}
                        />
                    )}
                </div>
            </div>
            <PlanSectionLines section={section} months={months} />
        </li>
    );
}

function AddPlanSection({ state }: { state: PlanSectionsState }): JSX.Element {
    const { isCreatingSection, isCreatePending, handleCreate, cancelCreatingSection, startCreatingSection } = state;
    if (isCreatingSection) {
        return (
            <CreateSectionForm isPending={isCreatePending} onSubmit={handleCreate} onCancel={cancelCreatingSection} />
        );
    }
    return (
        <button
            type="button"
            onClick={startCreatingSection}
            className="rounded-md px-2 py-1.5 text-sm font-medium text-blue-600 hover:bg-blue-50"
        >
            + Add section
        </button>
    );
}

function PlanMonthHeaders({ months, lockedMonths }: Pick<PlanGrid, "months" | "lockedMonths">): JSX.Element {
    const lock = useLockPlanMonthMutation();
    const isPending = useIsPlanPending();
    const loadFailed = useContext(PlanGridLoadErrorContext);

    return (
        <div className="col-span-full grid grid-cols-subgrid border-b border-slate-200 bg-slate-100 text-sm font-semibold text-slate-700">
            <span className="@xl/plan:sticky left-0 z-10 self-end bg-slate-100 px-3 py-3">Name</span>
            {months.map((month) => (
                <PlanMonthHeader key={month} month={month} error={lock.variables === month ? lock.error : null}>
                    {lockedMonths.includes(month) ? (
                        <LockedMonthIndicator month={month} />
                    ) : (
                        <LockMonthButton
                            month={month}
                            locking={lock.isPending && lock.variables === month}
                            disabled={isPending || loadFailed}
                            onLock={() => lock.mutate(month)}
                        />
                    )}
                </PlanMonthHeader>
            ))}
        </div>
    );
}

function PlanMonthHeader({
    month,
    error,
    children,
}: {
    month: string;
    error: Error | null;
    children: ReactNode;
}): JSX.Element {
    return (
        <div className="border-l border-slate-200 px-3 py-2 text-right">
            <div className="flex items-center justify-end gap-1">
                <time dateTime={month}>{month}</time>
                {children}
            </div>
            {error !== null ? (
                <span role="alert" className="text-xs font-normal text-red-700">
                    {error.message}
                </span>
            ) : null}
        </div>
    );
}

function LockedMonthIndicator({ month }: { month: string }): JSX.Element {
    return (
        <span
            role="img"
            aria-label={`Month ${month} locked`}
            title="Month locked"
            className="inline-grid size-7 place-items-center text-emerald-700"
        >
            <MonthLockIcon locked />
        </span>
    );
}

interface LockMonthButtonProps {
    month: string;
    locking: boolean;
    disabled: boolean;
    onLock: () => void;
}

function LockMonthButton({ month, locking, disabled, onLock }: LockMonthButtonProps): JSX.Element {
    const label = locking ? `Locking ${month}…` : `Lock month ${month}`;
    return (
        <button
            type="button"
            aria-label={label}
            title={label}
            aria-busy={locking}
            disabled={disabled}
            onClick={onLock}
            className="inline-grid size-7 place-items-center rounded text-slate-500 hover:bg-slate-200 hover:text-slate-800 focus-visible:outline-blue-500 disabled:opacity-50 motion-safe:aria-busy:animate-pulse"
        >
            <MonthLockIcon locked={false} />
        </button>
    );
}

function MonthLockIcon({ locked }: { locked: boolean }): JSX.Element {
    return (
        <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            className="size-4"
        >
            <path d={locked ? "M8 11V7a4 4 0 0 1 8 0v4" : "M8 11V7a4 4 0 0 1 8 0"} />
            <rect x="5" y="11" width="14" height="10" rx="2" />
        </svg>
    );
}
