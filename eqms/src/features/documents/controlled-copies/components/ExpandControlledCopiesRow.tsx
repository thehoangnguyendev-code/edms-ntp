import React, { useEffect, useState } from "react";
import { TableEmptyState } from "@/components/ui/table/TableEmptyState";
import { authTokenStore } from "@/lib/authTokenStore";
import { motion } from "framer-motion";
import { EXPAND_CONTENT_MOTION, useExpandTransition } from "@/components/ui/table/expandMotion";
import { PortalDropdownMenu } from "@/components/ui/dropdown";
import { Badge, type BadgeColor } from "@/components/ui/badge/Badge";
import { useNavigateWithLoading } from "@/hooks/useNavigateWithLoading";
import { usePortalDropdown, type PortalDropdownPosition } from "@/hooks/usePortalDropdown";
import { ROUTES } from "@/config/routes";
import { CONTROLLED_COPY_MUTATED_EVENT, documentApi } from "@/api/documents";
import { buildControlledCopySnapshotState } from "@/features/documents/shared/detailSnapshotHelpers";
import { formatDateTime, formatDateTimeParts, formatDateUS } from "@/utils/format";
import { getStatusBadgeColor } from "@/utils/status";
import { hasControlledCopyExpansion } from "@/features/documents/shared/rowExpansion";
import { cn } from "@/components/ui/utils";
import { formatControlledCopyNumber, formatDocumentLabel, formatDocumentRevisionLabel } from "@/features/documents/controlled-copies/display";
import { getControlledCopyMemberRecipientText } from "@/features/documents/controlled-copies/distributionDisplay";
import { normalizeControlledCopyRecord } from "@/features/documents/controlled-copies/controlledCopyMapping";
import { normalizeControlledCopyStatusLabel } from "@/features/documents/controlled-copies/status";
import type { ControlledCopy } from "@/features/documents/controlled-copies/controlledCopies.types";
import { FileX, MoreVertical, RefreshCw, Send, Shredder } from "lucide-react";
import { IconArrowBackUp, IconInfoCircle, IconShape3, IconX } from "@tabler/icons-react";
import {
  getControlledCopyActionDecision,
} from "@/utils/documents/controlledCopyCapabilities";
import { TableMarkup, TABLE_STYLES } from "@/components/ui/table/tablePrimitives";
import { tr, trFormat } from "@/i18n";

const CONTROLLED_COPY_CHILDREN_CACHE = new Map<string, { copies: ControlledCopy[]; expiresAt: number }>();
const CHILDREN_CACHE_TTL_MS = 5_000;
const childrenCacheKey = (batchId: string) => `${authTokenStore.get() ?? "anonymous"}::${batchId}`;
const CONTROLLED_COPY_CHILDREN_IN_FLIGHT = new Map<string, Promise<ControlledCopy[]>>();
const CHILD_PAGE_SIZE = 50;
// Bound the module-level cache so a long session that browses many large batches can't grow it
// without limit (each entry can hold up to CHILD_PAGE_SIZE records). Only one batch is ever
// expanded at a time in the list, and the detail view reads at most one, so a modest cap is
// safe; oldest insertion is evicted first (Map preserves insertion order).
const CHILDREN_CACHE_MAX_ENTRIES = 24;

// A distribute/recall/cancel/report-lost-damaged/reissue done anywhere (including on another page, e.g. the
// Report Lost/Damaged screen) changes a member's status, so the cached children are no longer trustworthy.
// Without this the expanded batch kept showing a copy reported damaged as "Distributed".
if (typeof window !== "undefined") {
  window.addEventListener(CONTROLLED_COPY_MUTATED_EVENT, () => {
    CONTROLLED_COPY_CHILDREN_CACHE.clear();
    CONTROLLED_COPY_CHILDREN_IN_FLIGHT.clear();
  });
}

const writeChildrenCache = (batchId: string, copies: ControlledCopy[], key = childrenCacheKey(batchId)) => {
  CONTROLLED_COPY_CHILDREN_CACHE.delete(key);
  CONTROLLED_COPY_CHILDREN_CACHE.set(key, { copies, expiresAt: Date.now() + CHILDREN_CACHE_TTL_MS });
  while (CONTROLLED_COPY_CHILDREN_CACHE.size > CHILDREN_CACHE_MAX_ENTRIES) {
    const oldest = CONTROLLED_COPY_CHILDREN_CACHE.keys().next().value;
    if (oldest === undefined) break;
    CONTROLLED_COPY_CHILDREN_CACHE.delete(oldest);
  }
};

interface ExpandControlledCopiesRowProps {
  source: {
    id: string;
    batchId?: string;
    batchNumber?: string;
    copyIds?: string[];
    distributionBatchId?: string;
    distributionBatchNumber?: string;
    requestedAt?: string;
    requestedBy?: string;
    createdDate?: string;
    createdTime?: string;
    controlledCopyNumber?: string;
    documentNumber?: string;
    documentTitle?: string;
    revisionNumber?: string;
    validUntil?: string;
    expiryDate?: string;
    distributionList?: string;
    distributionRecipients?: string;
    status?: string;
    statusCode?: string;
    batchQuantity?: number;
  };
  isExpanded: boolean;
  visibleColumnsLength: number;
  onViewDetails?: (copy: ControlledCopy) => void;
  onDistribute?: (copy: ControlledCopy) => void;
  onRecall?: (copy: ControlledCopy) => void;
  onCancel?: (copy: ControlledCopy) => void;
  onReportLostDamaged?: (copy: ControlledCopy) => void;
  onReissue?: (copy: ControlledCopy) => void;
}

const getBadgeColor = (statusCode?: string, statusLabel?: string): BadgeColor =>
  getStatusBadgeColor(statusLabel, statusCode) ?? "slate";

export const getCachedControlledCopyChildren = (batchId: string) => {
  const key = childrenCacheKey(batchId);
  const cached = CONTROLLED_COPY_CHILDREN_CACHE.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.copies;
  CONTROLLED_COPY_CHILDREN_CACHE.delete(key);
  return null;
};

export const invalidateControlledCopyChildren = (batchId: string) => {
  if (batchId) {
    const key = childrenCacheKey(batchId);
    CONTROLLED_COPY_CHILDREN_CACHE.delete(key);
    CONTROLLED_COPY_CHILDREN_IN_FLIGHT.delete(key);
  }
};

export const preloadControlledCopyChildren = async (batchId: string) => {
  if (!batchId) return [];
  const key = childrenCacheKey(batchId);
  const cached = getCachedControlledCopyChildren(batchId);
  if (cached) return cached;
  const existing = CONTROLLED_COPY_CHILDREN_IN_FLIGHT.get(key);
  if (existing) return existing;
  const promise = documentApi.getControlledCopyDistributionBatchCopies(batchId, {page: 1, limit: CHILD_PAGE_SIZE})
    .then((result) => {
      const copies = (result.data || []).map((item) => normalizeControlledCopyRecord(item));
      // An invalidated response must not repopulate the cache or erase a newer request.
      if (CONTROLLED_COPY_CHILDREN_IN_FLIGHT.get(key) === promise) {
        writeChildrenCache(batchId, copies, key);
        CONTROLLED_COPY_CHILDREN_IN_FLIGHT.delete(key);
      }
      return copies;
    }).catch((error) => {
      if (CONTROLLED_COPY_CHILDREN_IN_FLIGHT.get(key) === promise) CONTROLLED_COPY_CHILDREN_IN_FLIGHT.delete(key);
      throw error;
    });
  CONTROLLED_COPY_CHILDREN_IN_FLIGHT.set(key, promise);
  return promise;
};

const ExpandedControlledCopyRow: React.FC<{
  copy: ControlledCopy;
  rowNumber: number;
  onViewDetails: (copy: ControlledCopy) => void;
  onDistribute?: (copy: ControlledCopy) => void;
  onRecall?: (copy: ControlledCopy) => void;
  onCancel?: (copy: ControlledCopy) => void;
  onReportLostDamaged?: (copy: ControlledCopy) => void;
  onReissue?: (copy: ControlledCopy) => void;
}> = ({
  copy,
  rowNumber,
  onViewDetails,
  onDistribute,
  onRecall,
  onCancel,
  onReportLostDamaged,
  onReissue,
}) => {
  const { openId, position, getRef, toggle, close } = usePortalDropdown();
  // The member page carries server decisions; opening a menu never starts another request.
  const capabilities = copy.capabilities ?? null;
  const loading = false;
  const recallDecision = getControlledCopyActionDecision(capabilities, "recallCopy");
  const distributeDecision = getControlledCopyActionDecision(capabilities, "distributeCopy");
  const cancelDecision = getControlledCopyActionDecision(capabilities, "cancelRequest");
  const reportLostDamagedDecision = getControlledCopyActionDecision(capabilities, "reportLostDamaged");
  const reissueDecision = getControlledCopyActionDecision(capabilities, "replaceLostDamaged");
  const tdClass = "py-1.5 px-2.5 text-slate-700 whitespace-nowrap border-b border-slate-100";
  const statusLabel = normalizeControlledCopyStatusLabel(copy.status, copy.statusInfo as any);

  return (
    <TableMarkup.Row className="hover:bg-slate-50 transition-colors">
      <TableMarkup.Cell className={cn(tdClass, "text-center text-slate-500 font-medium")}>{rowNumber}</TableMarkup.Cell>
      <TableMarkup.Cell
        className={cn(tdClass, "font-medium text-emerald-600 cursor-pointer hover:underline")}
        onClick={() => onViewDetails(copy)}
      >
        {formatControlledCopyNumber(copy.controlledCopyNumber)}
      </TableMarkup.Cell>
      <TableMarkup.Cell className={tdClass}>{formatDateTimeParts(copy.createdDate, copy.createdTime)}</TableMarkup.Cell>
      <TableMarkup.Cell className={tdClass}>{copy.openedBy || "-"}</TableMarkup.Cell>
      <TableMarkup.Cell className={cn(tdClass, "font-medium text-slate-900")}>{copy.name || "-"}</TableMarkup.Cell>
      {/* Each child row is exactly one physical copy. */}
      <TableMarkup.Cell className={tdClass}>1</TableMarkup.Cell>
      <TableMarkup.Cell className={tdClass}>
        <Badge color={getBadgeColor(copy.statusCode || copy.statusInfo?.id, statusLabel)} size="sm">
          {statusLabel}
        </Badge>
      </TableMarkup.Cell>
      <TableMarkup.Cell className={tdClass}>{formatDateUS(copy.validUntil)}</TableMarkup.Cell>
      <TableMarkup.Cell className={tdClass}>{copy.expiryDate ? formatDateUS(copy.expiryDate) : "-"}</TableMarkup.Cell>
      <TableMarkup.Cell className={tdClass}>
        <span className="font-medium text-slate-900">{formatDocumentLabel(copy)}</span>
      </TableMarkup.Cell>
      <TableMarkup.Cell className={tdClass}>{getControlledCopyMemberRecipientText(copy) || "-"}</TableMarkup.Cell>
      <TableMarkup.Cell className={tdClass}>{copy.recallDate ? formatDateUS(copy.recallDate) : "-"}</TableMarkup.Cell>
      <TableMarkup.Cell className={tdClass}>{copy.recallReason || "-"}</TableMarkup.Cell>
      <TableMarkup.Cell className={tdClass}>
        <span className="font-medium text-slate-900">{formatDocumentRevisionLabel(copy)}</span>
      </TableMarkup.Cell>
      <TableMarkup.Cell className={tdClass}>{copy.lastUpdatedAt ? formatDateTime(copy.lastUpdatedAt) : "-"}</TableMarkup.Cell>
      <TableMarkup.Cell
        onClick={(e) => e.stopPropagation()}
        className="border-b border-l border-slate-200 bg-white py-3 px-4 text-center whitespace-nowrap group-hover:bg-slate-50 transition-colors"
      >
        <button
          ref={getRef(copy.id)}
          onClick={(e) => {
            e.stopPropagation();
            toggle(copy.id, e);
          }}
          className="inline-flex items-center justify-center h-7 w-7 md:h-8 md:w-8 rounded-lg hover:bg-slate-200 text-slate-600 transition-colors"
          aria-label={tr("More actions")}
        >
          <MoreVertical className="h-3.5 w-3.5 md:h-4 md:w-4" />
        </button>
        <ChildDropdownMenu
          isOpen={openId === copy.id}
          onClose={close}
          position={position}
          isCapabilityLoading={loading}
          recallDecision={recallDecision}
          distributeDecision={distributeDecision}
          cancelDecision={cancelDecision}
          reportLostDamagedDecision={reportLostDamagedDecision}
          reissueDecision={reissueDecision}
          onViewDetails={() => onViewDetails(copy)}
          onDistribute={onDistribute ? () => onDistribute(copy) : undefined}
          onRecall={onRecall ? () => onRecall(copy) : undefined}
          onCancel={onCancel ? () => onCancel(copy) : undefined}
          onReportLostDamaged={onReportLostDamaged ? () => onReportLostDamaged(copy) : undefined}
          onReissue={onReissue ? () => onReissue(copy) : undefined}
        />
      </TableMarkup.Cell>
    </TableMarkup.Row>
  );
};

const SkeletonRow: React.FC<{ rowNumber: number }> = ({ rowNumber }) => {
  const tdClass = "py-1.5 px-2.5 text-slate-700 whitespace-nowrap border-b border-slate-100";
  const skeletonClass = "h-3.5 rounded bg-slate-200/70 animate-pulse";
  return (
    <TableMarkup.Row className="bg-white">
      <TableMarkup.Cell className={cn(tdClass, "text-center text-slate-500 font-medium")}>{rowNumber}</TableMarkup.Cell>
      <TableMarkup.Cell className={tdClass}><div className={cn(skeletonClass, "w-24")} /></TableMarkup.Cell>
      <TableMarkup.Cell className={tdClass}><div className={cn(skeletonClass, "w-28")} /></TableMarkup.Cell>
      <TableMarkup.Cell className={tdClass}><div className={cn(skeletonClass, "w-20")} /></TableMarkup.Cell>
      <TableMarkup.Cell className={tdClass}><div className={cn(skeletonClass, "w-40")} /></TableMarkup.Cell>
      <TableMarkup.Cell className={tdClass}><div className={cn(skeletonClass, "w-8")} /></TableMarkup.Cell>
      <TableMarkup.Cell className={tdClass}><div className={cn(skeletonClass, "w-20")} /></TableMarkup.Cell>
      <TableMarkup.Cell className={tdClass}><div className={cn(skeletonClass, "w-24")} /></TableMarkup.Cell>
      <TableMarkup.Cell className={tdClass}><div className={cn(skeletonClass, "w-24")} /></TableMarkup.Cell>
      <TableMarkup.Cell className={tdClass}><div className={cn(skeletonClass, "w-28")} /></TableMarkup.Cell>
      <TableMarkup.Cell className={tdClass}><div className={cn(skeletonClass, "w-32")} /></TableMarkup.Cell>
      <TableMarkup.Cell className={tdClass}><div className={cn(skeletonClass, "w-24")} /></TableMarkup.Cell>
      <TableMarkup.Cell className={tdClass}><div className={cn(skeletonClass, "w-32")} /></TableMarkup.Cell>
      <TableMarkup.Cell className={tdClass}><div className={cn(skeletonClass, "w-28")} /></TableMarkup.Cell>
      <TableMarkup.Cell className={tdClass}><div className={cn(skeletonClass, "w-28")} /></TableMarkup.Cell>
      <TableMarkup.Cell className={cn(tdClass, "text-center")}><div className={cn(skeletonClass, "w-7 mx-auto")} /></TableMarkup.Cell>
    </TableMarkup.Row>
  );
};

const ChildDropdownMenu: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  position: PortalDropdownPosition;
  isCapabilityLoading?: boolean;
  recallDecision?: ReturnType<typeof getControlledCopyActionDecision> | null;
  distributeDecision?: ReturnType<typeof getControlledCopyActionDecision> | null;
  cancelDecision?: ReturnType<typeof getControlledCopyActionDecision> | null;
  reportLostDamagedDecision?: ReturnType<typeof getControlledCopyActionDecision> | null;
  reissueDecision?: ReturnType<typeof getControlledCopyActionDecision> | null;
  onViewDetails?: () => void;
  onDistribute?: () => void;
  onRecall?: () => void;
  onCancel?: () => void;
  onReportLostDamaged?: () => void;
  onReissue?: () => void;
}> = ({
  isOpen,
  onClose,
  position,
  isCapabilityLoading = false,
  recallDecision,
  distributeDecision,
  cancelDecision,
  reportLostDamagedDecision,
  reissueDecision,
  onViewDetails,
  onDistribute,
  onRecall,
  onCancel,
  onReportLostDamaged,
  onReissue,
}) => {
  return (
    <PortalDropdownMenu isOpen={isOpen} onClose={onClose} position={position} minWidth={200}>
      <div className="py-1">
        {onViewDetails && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              onViewDetails();
              onClose();
            }}
            className="flex w-full items-center gap-2 px-3 py-2 text-xs text-slate-500 hover:bg-slate-50 active:bg-slate-100 transition-colors"
          >
            <IconInfoCircle className="h-4 w-4 flex-shrink-0" />
            <span className="font-medium">{tr("View Details")}</span>
          </button>
        )}
        {onDistribute && !isCapabilityLoading && distributeDecision?.allowed && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              onDistribute();
              onClose();
            }}
            className="flex w-full items-center gap-2 px-3 py-2 text-xs text-slate-500 hover:bg-slate-50 active:bg-slate-100 transition-colors"
          >
            <IconShape3 className="h-4 w-4 flex-shrink-0" />
            <span className="font-medium">{tr("Distribute")}</span>
          </button>
        )}
        {onRecall && !isCapabilityLoading && recallDecision?.allowed && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              if (isCapabilityLoading) return;
              onRecall();
              onClose();
            }}
            disabled={isCapabilityLoading}
            title={isCapabilityLoading ? tr("Capability information is still loading.") : ""}
            className="flex w-full items-center gap-2 px-3 py-2 text-xs text-slate-500 hover:bg-slate-50 active:bg-slate-100 transition-colors disabled:cursor-not-allowed disabled:opacity-50"
          >
            <IconArrowBackUp className="h-4 w-4 flex-shrink-0" />
            <span className="font-medium">{tr("Recall")}</span>
          </button>
        )}
        {onCancel && !isCapabilityLoading && cancelDecision?.allowed && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              if (isCapabilityLoading) return;
              onCancel();
              onClose();
            }}
            disabled={isCapabilityLoading}
            title={isCapabilityLoading ? tr("Capability information is still loading.") : ""}
            className="flex w-full items-center gap-2 px-3 py-2 text-xs text-slate-500 hover:bg-slate-50 active:bg-slate-100 transition-colors disabled:cursor-not-allowed disabled:opacity-50"
          >
            <IconX className="h-4 w-4 flex-shrink-0" />
            <span className="font-medium">{tr("Cancel Request")}</span>
          </button>
        )}
        {onReportLostDamaged && !isCapabilityLoading && reportLostDamagedDecision?.allowed && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              if (isCapabilityLoading) return;
              onReportLostDamaged();
              onClose();
            }}
            disabled={isCapabilityLoading}
            title={isCapabilityLoading ? tr("Capability information is still loading.") : ""}
            className="flex w-full items-center gap-2 px-3 py-2 text-xs text-slate-500 hover:bg-slate-50 active:bg-slate-100 transition-colors disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Shredder className="h-4 w-4 flex-shrink-0" />
            <span className="font-medium">{tr("Report Lost/Damaged")}</span>
          </button>
        )}
        {onReissue && !isCapabilityLoading && reissueDecision?.allowed && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              if (isCapabilityLoading) return;
              onReissue();
              onClose();
            }}
            disabled={isCapabilityLoading}
            title={isCapabilityLoading ? tr("Capability information is still loading.") : ""}
            className="flex w-full items-center gap-2 px-3 py-2 text-xs text-slate-500 hover:bg-slate-50 active:bg-slate-100 transition-colors disabled:cursor-not-allowed disabled:opacity-50"
          >
            <RefreshCw className="h-4 w-4 flex-shrink-0" />
            <span className="font-medium">{tr("Reissue Copy")}</span>
          </button>
        )}
      </div>
    </PortalDropdownMenu>
  );
};

export const ExpandControlledCopiesRow: React.FC<ExpandControlledCopiesRowProps> = ({
  source,
  isExpanded,
  visibleColumnsLength,
  onViewDetails,
  onDistribute,
  onRecall,
  onCancel,
  onReportLostDamaged,
  onReissue,
}) => {
  const { navigateTo, navigateToPrepared } = useNavigateWithLoading();
  const transitionConfig = useExpandTransition();
  const [isLoading, setIsLoading] = useState(false);
  const { openId, position, getRef, toggle, close } = usePortalDropdown();
  const batchKey = source.batchId || source.distributionBatchId || source.id;
  const hasChildren = hasControlledCopyExpansion(source);
  const expectedChildCount = Number(source.batchQuantity ?? source.copyIds?.length ?? 0);
  const [copies, setCopies] = useState<ControlledCopy[] | null>(() => getCachedControlledCopyChildren(batchKey));
  const [childPage, setChildPage] = useState(1);
  const [totalChildren, setTotalChildren] = useState(expectedChildCount);
  const totalChildPages = Math.max(1, Math.ceil(totalChildren / CHILD_PAGE_SIZE));

  useEffect(() => {
    setChildPage(1);
    setTotalChildren(expectedChildCount);
    setCopies(getCachedControlledCopyChildren(batchKey));
  }, [batchKey, expectedChildCount]);

  useEffect(() => {
    if (!isExpanded || !hasChildren) return;
    let mounted = true;

    const cached = childPage === 1 && batchKey ? getCachedControlledCopyChildren(batchKey) : null;
    if (cached) {
      setCopies(cached);
      setIsLoading(false);
      return () => {
        mounted = false;
      };
    }

    setIsLoading(true);
    const request = childPage === 1
      ? preloadControlledCopyChildren(batchKey).then((data) => ({ data, pagination: null }))
      : documentApi.getControlledCopyDistributionBatchCopies(batchKey, {
        page: childPage,
        limit: CHILD_PAGE_SIZE,
      }).then((result) => ({
        data: (result.data || []).map((item) => normalizeControlledCopyRecord(item)),
        pagination: result.pagination,
      }));

    void request
      .then((result) => {
        if (mounted) {
          setCopies(result.data);
          if (result.pagination?.total !== undefined) {
            setTotalChildren(result.pagination.total);
          }
        }
      })
      .catch((error) => {
        console.error("Failed to load controlled copy batch items", error);
        if (mounted) {
          setCopies([]);
        }
      })
      .finally(() => {
        if (mounted) {
          setIsLoading(false);
        }
      });

    return () => {
      mounted = false;
    };
  }, [batchKey, childPage, isExpanded, hasChildren]);

  const openDetail = (copyId: string) => {
      void navigateToPrepared(
        ROUTES.DOCUMENTS.CONTROLLED_COPIES.DETAIL(copyId),
        async () => ({
          ...buildControlledCopySnapshotState(await documentApi.getControlledCopyDetailSnapshotById(copyId)),
        }),
    ).catch((error) => {
      console.error("Failed to preload controlled copy detail", error);
      navigateTo(ROUTES.DOCUMENTS.CONTROLLED_COPIES.DETAIL(copyId));
    });
  };

  const handleViewDetails = (copy: ControlledCopy) => {
    if (onViewDetails) {
      onViewDetails(copy);
      return;
    }
    openDetail(copy.id);
  };

  const handleRecall = (copy: ControlledCopy) => {
    if (onRecall) {
      onRecall(copy);
      return;
    }
    openDetail(copy.id);
  };

  const handleCancel = (copy: ControlledCopy) => {
    if (onCancel) {
      onCancel(copy);
      return;
    }
    openDetail(copy.id);
  };

  const handleReportLostDamaged = (copy: ControlledCopy) => {
    if (onReportLostDamaged) {
      onReportLostDamaged(copy);
      return;
    }
    openDetail(copy.id);
  };

  const handleReissue = (copy: ControlledCopy) => {
    if (onReissue) {
      onReissue(copy);
      return;
    }
    openDetail(copy.id);
  };

  return (
    // Mounted by the table only while expanded; the table owns the presence boundary, so the opening and closing motions run
    // here (see DataTable).
    isExpanded && hasChildren ? (
        <motion.tr
          key={`expanded-controlled-copies-${source.id}`}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={transitionConfig}
          className="bg-slate-50/50"
        >
          <TableMarkup.Cell colSpan={visibleColumnsLength - 1} className="p-0 border-b border-slate-200">
            <motion.div
              {...EXPAND_CONTENT_MOTION}
              transition={transitionConfig}
              className="overflow-hidden"
            >
              <div className="p-4 md:p-5">
                <div className="ml-9 flex flex-col gap-4 items-start">
                  {(isLoading || !copies) && totalChildren > 0 && (
                    <div className="w-full">
                      <p className="text-2xs font-semibold text-slate-500 uppercase tracking-wider mb-1.5">
                        {trFormat("Controlled Copies ({count})", { count: totalChildren })}
                      </p>
                      <div className="rounded-lg border border-slate-200 overflow-hidden inline-block max-w-full">
                        <TableMarkup.Root className="text-xs table-auto w-auto">
                          <TableMarkup.Head>
                            <TableMarkup.Row className="bg-slate-100 border-b border-slate-200 uppercase">
                              <TableMarkup.HeaderCell className={TABLE_STYLES.table7}>{tr("No.")}</TableMarkup.HeaderCell>
                              <TableMarkup.HeaderCell className={TABLE_STYLES.table9}>{tr("Document Number")}</TableMarkup.HeaderCell>
                              <TableMarkup.HeaderCell className={TABLE_STYLES.table9}>{tr("Created")}</TableMarkup.HeaderCell>
                              <TableMarkup.HeaderCell className={TABLE_STYLES.table9}>{tr("Opened By")}</TableMarkup.HeaderCell>
                              <TableMarkup.HeaderCell className={TABLE_STYLES.table9}>{tr("Controlled Copy Name")}</TableMarkup.HeaderCell>
                              <TableMarkup.HeaderCell className={TABLE_STYLES.table9}>{tr("Quantity")}</TableMarkup.HeaderCell>
                              <TableMarkup.HeaderCell className={TABLE_STYLES.table9}>{tr("Status")}</TableMarkup.HeaderCell>
                              <TableMarkup.HeaderCell className={TABLE_STYLES.table9}>{tr("Valid Until")}</TableMarkup.HeaderCell>
                              <TableMarkup.HeaderCell className={TABLE_STYLES.table9}>{tr("Expiry Date")}</TableMarkup.HeaderCell>
                              <TableMarkup.HeaderCell className={TABLE_STYLES.table9}>{tr("Document")}</TableMarkup.HeaderCell>
                              <TableMarkup.HeaderCell className={TABLE_STYLES.table9}>{tr("Distribution List")}</TableMarkup.HeaderCell>
                              <TableMarkup.HeaderCell className={TABLE_STYLES.table9}>{tr("Recall Date")}</TableMarkup.HeaderCell>
                              <TableMarkup.HeaderCell className={TABLE_STYLES.table9}>{tr("Reason for Recall")}</TableMarkup.HeaderCell>
                              <TableMarkup.HeaderCell className={TABLE_STYLES.table9}>{tr("Document Revision")}</TableMarkup.HeaderCell>
                              <TableMarkup.HeaderCell className={TABLE_STYLES.table9}>{tr("Last Updated")}</TableMarkup.HeaderCell>
                              <TableMarkup.HeaderCell className={TABLE_STYLES.table8}>
                                {tr("Action")}
                              </TableMarkup.HeaderCell>
                            </TableMarkup.Row>
                          </TableMarkup.Head>
                          <TableMarkup.Body className="divide-y divide-slate-100 bg-white">
                            {Array.from({ length: Math.min(CHILD_PAGE_SIZE, Math.max(0, totalChildren - ((childPage - 1) * CHILD_PAGE_SIZE))) }).map((_, idx) => (
                              <SkeletonRow key={`controlled-copy-skeleton-${idx}`} rowNumber={((childPage - 1) * CHILD_PAGE_SIZE) + idx + 1} />
                            ))}
                          </TableMarkup.Body>
                        </TableMarkup.Root>
                      </div>
                    </div>
                  )}

                  {!isLoading && copies && copies.length > 0 && (
                    <div className="w-full">
                      <p className="text-2xs font-semibold text-slate-500 uppercase tracking-wider mb-1.5">
                        {trFormat("Controlled Copies ({count})", { count: totalChildren || copies.length })}
                      </p>
                      <div className="rounded-lg border border-slate-200 overflow-hidden inline-block max-w-full">
                        <TableMarkup.Root className="text-xs table-auto w-auto">
                          <TableMarkup.Head>
                            <TableMarkup.Row className="bg-slate-100 border-b border-slate-200 uppercase">
                              <TableMarkup.HeaderCell className={TABLE_STYLES.table7}>{tr("No.")}</TableMarkup.HeaderCell>
                              <TableMarkup.HeaderCell className={TABLE_STYLES.table9}>{tr("Document Number")}</TableMarkup.HeaderCell>
                              <TableMarkup.HeaderCell className={TABLE_STYLES.table9}>{tr("Created")}</TableMarkup.HeaderCell>
                              <TableMarkup.HeaderCell className={TABLE_STYLES.table9}>{tr("Opened By")}</TableMarkup.HeaderCell>
                              <TableMarkup.HeaderCell className={TABLE_STYLES.table9}>{tr("Controlled Copy Name")}</TableMarkup.HeaderCell>
                              <TableMarkup.HeaderCell className={TABLE_STYLES.table9}>{tr("Quantity")}</TableMarkup.HeaderCell>
                              <TableMarkup.HeaderCell className={TABLE_STYLES.table9}>{tr("Status")}</TableMarkup.HeaderCell>
                              <TableMarkup.HeaderCell className={TABLE_STYLES.table9}>{tr("Valid Until")}</TableMarkup.HeaderCell>
                              <TableMarkup.HeaderCell className={TABLE_STYLES.table9}>{tr("Expiry Date")}</TableMarkup.HeaderCell>
                              <TableMarkup.HeaderCell className={TABLE_STYLES.table9}>{tr("Document")}</TableMarkup.HeaderCell>
                              <TableMarkup.HeaderCell className={TABLE_STYLES.table9}>{tr("Distribution List")}</TableMarkup.HeaderCell>
                              <TableMarkup.HeaderCell className={TABLE_STYLES.table9}>{tr("Recall Date")}</TableMarkup.HeaderCell>
                              <TableMarkup.HeaderCell className={TABLE_STYLES.table9}>{tr("Reason for Recall")}</TableMarkup.HeaderCell>
                              <TableMarkup.HeaderCell className={TABLE_STYLES.table9}>{tr("Document Revision")}</TableMarkup.HeaderCell>
                              <TableMarkup.HeaderCell className={TABLE_STYLES.table9}>{tr("Last Updated")}</TableMarkup.HeaderCell>
                              <TableMarkup.HeaderCell className={TABLE_STYLES.table8}>
                                {tr("Action")}
                              </TableMarkup.HeaderCell>
                            </TableMarkup.Row>
                          </TableMarkup.Head>
                          <TableMarkup.Body className="divide-y divide-slate-100 bg-white">
                            {copies.map((copy, idx) => (
                              <ExpandedControlledCopyRow
                                key={copy.id}
                                copy={copy}
                                rowNumber={((childPage - 1) * CHILD_PAGE_SIZE) + idx + 1}
                                onViewDetails={handleViewDetails}
                                onDistribute={onDistribute}
                                onRecall={onRecall}
                                onCancel={onCancel}
                                onReportLostDamaged={onReportLostDamaged}
                                onReissue={onReissue}
                              />
                            ))}
                          </TableMarkup.Body>
                        </TableMarkup.Root>
                      </div>
                      {totalChildPages > 1 && (
                        <div className="mt-3 flex items-center justify-end gap-3 text-2xs text-slate-600">
                          <span>
                            {trFormat("{from}-{to} of {total}", { from: ((childPage - 1) * CHILD_PAGE_SIZE) + 1, to: Math.min(childPage * CHILD_PAGE_SIZE, totalChildren), total: totalChildren })}
                          </span>
                          <button
                            type="button"
                            onClick={() => setChildPage((page) => Math.max(1, page - 1))}
                            disabled={childPage <= 1 || isLoading}
                            className="rounded border border-slate-200 px-2 py-1 font-medium hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            {tr("Previous")}
                          </button>
                          <button
                            type="button"
                            onClick={() => setChildPage((page) => Math.min(totalChildPages, page + 1))}
                            disabled={childPage >= totalChildPages || isLoading}
                            className="rounded border border-slate-200 px-2 py-1 font-medium hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            {tr("Next")}
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {!isLoading && copies && copies.length === 0 && (
                    <TableEmptyState title={tr("No controlled copies found")} description={tr("No controlled copies found in this batch.")} />
                  )}
                </div>
              </div>
            </motion.div>
          </TableMarkup.Cell>
        </motion.tr>
    ) : null
  );
};
