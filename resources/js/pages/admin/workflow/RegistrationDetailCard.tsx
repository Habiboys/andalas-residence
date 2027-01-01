import { Link, router } from '@inertiajs/react';
import * as amendments from '@/actions/App/Http/Controllers/ResidenceAmendmentController';
import * as workflow from '@/actions/App/Http/Controllers/ResidenceWorkflowController';
import { verifikasiPembayaran as adminVerifikasiPembayaran } from '@/routes/admin';
import { verifikasiPembayaran as adminLayananVerifikasiPembayaran } from '@/routes/admin_layanan';
import { bukti as pembayaranBukti } from '@/routes/andalas/pembayaran';
import { Button, Modal, StatusBadge } from '@/andalas/components/ui';
import { formatDate, formatDateTime, formatRupiah } from '@/andalas/lib/format';
import {
    AlertTriangle,
    ArrowLeftRight,
    ArrowRight,
    BedDouble,
    CalendarRange,
    CheckCircle2,
    CreditCard,
    Download,
    Eye,
    Info,
    KeyRound,
    RefreshCw,
    ShieldAlert,
    SlidersHorizontal,
    Users,
    Wallet,
} from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import ChangeRegistrationStatusModal from './ChangeRegistrationStatusModal';
import MoveRoomModal from './MoveRoomModal';
import {
    ActionForm,
    ConfirmCheckbox,
    Field,
    WorkflowPanel,
    fieldInputClass,
} from './shared';
import {
    CATEGORY_LABELS,
    DECISION_LABELS,
    WORKFLOW_STATUS_LABELS,
    formatDocumentLabel,
    newReference,
    type Decision,
    type Document,
    type Invoice,
    type Registration,
    type Room,
} from './types';

function InfoChip({
    tone = 'neutral',
    children,
}: {
    tone?: 'success' | 'warning' | 'info' | 'danger' | 'neutral';
    children: ReactNode;
}) {
    const styles = {
        success: {
            wrap: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20 dark:bg-emerald-950/35 dark:text-emerald-300 dark:ring-emerald-500/30',
            dot: 'bg-emerald-500',
        },
        warning: {
            wrap: 'bg-amber-50 text-amber-800 ring-amber-600/25 dark:bg-amber-950/35 dark:text-amber-300 dark:ring-amber-500/30',
            dot: 'bg-amber-500',
        },
        info: {
            wrap: 'bg-sky-50 text-sky-700 ring-sky-600/20 dark:bg-sky-950/35 dark:text-sky-300 dark:ring-sky-500/30',
            dot: 'bg-sky-500',
        },
        danger: {
            wrap: 'bg-rose-50 text-rose-700 ring-rose-600/20 dark:bg-rose-950/35 dark:text-rose-300 dark:ring-rose-500/30',
            dot: 'bg-rose-500',
        },
        neutral: {
            wrap: 'bg-base-200/80 text-base-content/75 ring-base-content/15',
            dot: 'bg-base-content/45',
        },
    }[tone];

    return (
        <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset select-none ${styles.wrap}`}
        >
            <span
                className={`size-1.5 shrink-0 rounded-full ${styles.dot}`}
                aria-hidden="true"
            />
            {children}
        </span>
    );
}

function InfoCallout({
    tone,
    title,
    children,
}: {
    tone: 'success' | 'warning' | 'info' | 'neutral';
    title?: string;
    children: ReactNode;
}) {
    const styles = {
        success: {
            box: 'border-emerald-200 border-l-emerald-500 bg-emerald-50/75 text-emerald-950 dark:border-emerald-900/60 dark:border-l-emerald-400 dark:bg-emerald-950/25 dark:text-emerald-100',
            icon: (
                <CheckCircle2
                    className="mt-0.5 size-4 shrink-0 text-emerald-600 dark:text-emerald-400"
                    aria-hidden="true"
                />
            ),
        },
        warning: {
            box: 'border-amber-200 border-l-amber-500 bg-amber-50/80 text-amber-950 dark:border-amber-900/60 dark:border-l-amber-400 dark:bg-amber-950/25 dark:text-amber-100',
            icon: (
                <AlertTriangle
                    className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400"
                    aria-hidden="true"
                />
            ),
        },
        info: {
            box: 'border-sky-200 border-l-sky-500 bg-sky-50/75 text-sky-950 dark:border-sky-900/60 dark:border-l-sky-400 dark:bg-sky-950/25 dark:text-sky-100',
            icon: (
                <Info
                    className="mt-0.5 size-4 shrink-0 text-sky-600 dark:text-sky-400"
                    aria-hidden="true"
                />
            ),
        },
        neutral: {
            box: 'border-base-300 border-l-base-content/40 bg-base-200/50 text-base-content',
            icon: (
                <Info
                    className="text-base-content/60 mt-0.5 size-4 shrink-0"
                    aria-hidden="true"
                />
            ),
        },
    }[tone];

    return (
        <div
            className={`flex items-start gap-3 rounded-xl border border-l-4 px-4 py-3 text-sm ${styles.box}`}
        >
            {styles.icon}
            <div className="min-w-0 flex-1 space-y-0.5">
                {title && (
                    <p className="text-[11px] font-semibold tracking-wide uppercase opacity-80">
                        {title}
                    </p>
                )}
                <div>{children}</div>
            </div>
        </div>
    );
}

function resolveStatusTone(
    statusValue: string,
): 'success' | 'warning' | 'info' | 'danger' | 'neutral' {
    switch (statusValue) {
        case 'aktif':
        case 'occupied':
        case 'accepted':
        case 'valid':
            return 'success';
        case 'admin_occupied':
        case 'submitted':
        case 'allocated':
            return 'info';
        case 'held':
        case 'waiting':
        case 'pending':
        case 'menunggu':
            return 'warning';
        case 'rejected':
        case 'revision':
            return 'danger';
        default:
            return 'neutral';
    }
}

function previewFileKind(path?: string): 'image' | 'pdf' | 'other' {
    const ext = (path?.split('.').pop() ?? '').toLowerCase();
    if (['jpg', 'jpeg', 'png', 'webp', 'gif'].includes(ext)) {
        return 'image';
    }
    if (ext === 'pdf') {
        return 'pdf';
    }
    return 'other';
}

function DocumentReviewSection({
    r,
    requiredDocumentKinds,
    latestDocuments,
}: {
    r: Registration;
    requiredDocumentKinds: string[];
    latestDocuments: Document[];
}) {
    const reviewableDocs = requiredDocumentKinds
        .map((kind) => ({
            kind,
            doc: latestDocuments.find((d) => d.kind === kind),
        }))
        .filter(
            (entry): entry is { kind: string; doc: Document } =>
                Boolean(entry.doc) &&
                (!r.completed_at || entry.kind.startsWith('pembiayaan_')) &&
                !r.keys_returned_at &&
                Boolean(r.can_review_documents),
        );

    const [drafts, setDrafts] = useState<
        Record<string, { status: 'valid' | 'revision'; notes: string }>
    >(() =>
        Object.fromEntries(
            latestDocuments.map((d) => [
                d.id,
                {
                    status: d.status === 'revision' ? 'revision' : 'valid',
                    notes: d.notes ?? '',
                },
            ]),
        ),
    );
    const docsSignature = latestDocuments
        .map((d) => `${d.id}:${d.status}:${d.notes ?? ''}`)
        .join('|');
    useEffect(() => {
        setDrafts(
            Object.fromEntries(
                latestDocuments.map((d) => [
                    d.id,
                    {
                        status: d.status === 'revision' ? 'revision' : 'valid',
                        notes: d.notes ?? '',
                    },
                ]),
            ),
        );
        // Sync review drafts immediately when server reloads latest documents.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [docsSignature]);
    const [validationError, setValidationError] = useState<string | null>(null);
    const [confirmOpen, setConfirmOpen] = useState(false);
    const [saving, setSaving] = useState(false);
    const [previewDoc, setPreviewDoc] = useState<{
        doc: Document;
        kind: string;
    } | null>(null);

    const hasPendingUnreviewed = requiredDocumentKinds.some((kind) => {
        const doc = latestDocuments.find((d) => d.kind === kind);
        return doc && doc.status === 'uploaded';
    });
    const allReviewed =
        requiredDocumentKinds.length > 0 &&
        requiredDocumentKinds.every((kind) => {
            const doc = latestDocuments.find((d) => d.kind === kind);
            return doc && ['valid', 'revision'].includes(doc.status);
        });

    const hasUnsavedChanges = reviewableDocs.some(({ doc }) => {
        const draft = drafts[doc.id];
        if (!draft) {
            return false;
        }
        const savedNotes = (doc.notes ?? '').trim();
        return (
            draft.status !== doc.status ||
            (draft.status === 'revision' &&
                draft.notes.trim() !== savedNotes) ||
            (draft.status === 'valid' && draft.notes.trim() !== savedNotes)
        );
    });

    const updateDraft = (
        docId: string,
        patch: Partial<{ status: 'valid' | 'revision'; notes: string }>,
    ) => {
        setValidationError(null);
        setDrafts((prev) => ({
            ...prev,
            [docId]: {
                status: prev[docId]?.status ?? 'valid',
                notes: prev[docId]?.notes ?? '',
                ...patch,
            },
        }));
    };

    const requestSaveConfirmation = () => {
        setValidationError(null);
        for (const { kind, doc } of reviewableDocs) {
            const draft = drafts[doc.id] ?? {
                status: doc.status === 'revision' ? 'revision' : 'valid',
                notes: doc.notes ?? '',
            };
            if (draft.status === 'revision' && draft.notes.trim() === '') {
                setValidationError(
                    `Catatan revisi wajib diisi untuk dokumen "${formatDocumentLabel(kind)}".`,
                );
                return;
            }
        }
        setConfirmOpen(true);
    };

    const submitAll = () => {
        if (saving) {
            return;
        }
        setSaving(true);
        const reviews = reviewableDocs.map(({ doc }) => {
            const draft = drafts[doc.id] ?? {
                status: doc.status === 'revision' ? 'revision' : 'valid',
                notes: doc.notes ?? '',
            };
            return {
                document_id: doc.id,
                status: draft.status,
                notes: draft.notes.trim() || null,
            };
        });

        router.post(
            workflow.reviewDocuments.url(r.id),
            { reviews },
            {
                preserveScroll: true,
                onFinish: () => {
                    setSaving(false);
                    setConfirmOpen(false);
                },
            },
        );
    };

    return (
        <details
            className="border-base-300 bg-base-100 rounded-xl border p-4"
            open={
                requiredDocumentKinds.length > 0 ||
                Boolean(r.can_review_documents)
            }
        >
            <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2 text-sm font-semibold">
                <span>
                    Dokumen pendaftaran ({requiredDocumentKinds.length})
                </span>
                {allReviewed ? (
                    <InfoChip tone="success">Sudah diperiksa</InfoChip>
                ) : hasPendingUnreviewed ? (
                    <InfoChip tone="warning">Belum diperiksa</InfoChip>
                ) : null}
            </summary>

            <div className="mt-3 space-y-4">
                {!r.can_review_documents && r.can_operate && (
                    <p className="border-base-300 bg-base-200/50 text-base-content/75 rounded-lg border px-3 py-2 text-xs">
                        Pemeriksaan dan persetujuan berkas pendaftar dilakukan
                        secara eksklusif oleh Fasilitator gedung terkait saat
                        proses verifikasi check-in (tidak menahan tahap
                        pembayaran).
                    </p>
                )}

                {requiredDocumentKinds.map((kind) => {
                    const doc = latestDocuments.find((d) => d.kind === kind);
                    const editable =
                        Boolean(doc) &&
                        (!r.completed_at || kind.startsWith('pembiayaan_')) &&
                        !r.keys_returned_at &&
                        Boolean(r.can_review_documents);
                    const draft = doc
                        ? (drafts[doc.id] ?? {
                              status:
                                  doc.status === 'revision'
                                      ? 'revision'
                                      : 'valid',
                              notes: doc.notes ?? '',
                          })
                        : null;

                    return (
                        <div
                            key={`${r.id}-${kind}`}
                            className="border-base-200 space-y-2.5 border-b pb-3.5 last:border-b-0"
                        >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="space-y-0.5">
                                    <p className="font-medium">
                                        {formatDocumentLabel(kind)}
                                    </p>
                                    {doc && (
                                        <p className="text-base-content/65 text-xs">
                                            {doc.reviewed_at
                                                ? `Terakhir diperiksa ${doc.reviewer?.nama ?? 'Fasilitator'} · ${formatDateTime(doc.reviewed_at)}`
                                                : 'Menunggu pemeriksaan fasilitator gedung'}
                                        </p>
                                    )}
                                </div>
                                <StatusBadge
                                    status={doc?.status ?? 'menunggu'}
                                    label={
                                        doc
                                            ? (WORKFLOW_STATUS_LABELS[
                                                  doc.status
                                              ] ?? doc.status)
                                            : 'Belum diunggah'
                                    }
                                />
                            </div>

                            {doc && (
                                <div className="space-y-1.5 text-sm">
                                    <div className="flex flex-wrap items-center gap-2">
                                        <button
                                            type="button"
                                            className="btn btn-xs btn-primary btn-outline gap-1"
                                            onClick={() =>
                                                setPreviewDoc({ doc, kind })
                                            }
                                        >
                                            <Eye className="size-3.5" />
                                            Preview
                                        </button>
                                        <a
                                            className="btn btn-xs btn-outline gap-1"
                                            href={workflow.document.url(doc.id)}
                                            target="_blank"
                                            rel="noreferrer"
                                        >
                                            <Download className="size-3.5" />
                                            Unduh berkas (v{doc.version})
                                        </a>
                                    </div>
                                    {doc.notes && (
                                        <p className="bg-base-200/50 text-base-content/80 rounded px-2.5 py-1 text-xs">
                                            Catatan tersimpan: {doc.notes}
                                        </p>
                                    )}
                                </div>
                            )}

                            {editable && doc && draft && (
                                <div className="bg-base-200/30 border-base-300 grid gap-3 rounded-lg border p-3 sm:grid-cols-2">
                                    <Field
                                        label="Keputusan pemeriksaan"
                                        name={`status-${doc.id}`}
                                    >
                                        <select
                                            className={fieldInputClass}
                                            value={draft.status}
                                            onChange={(e) =>
                                                updateDraft(doc.id, {
                                                    status: e.target.value as
                                                        | 'valid'
                                                        | 'revision',
                                                })
                                            }
                                        >
                                            <option value="valid">Valid</option>
                                            <option value="revision">
                                                Perlu revisi
                                            </option>
                                        </select>
                                    </Field>

                                    <Field
                                        name={`notes-${doc.id}`}
                                        label={
                                            draft.status === 'revision'
                                                ? 'Catatan revisi (wajib diisi)'
                                                : 'Catatan pemeriksaan (opsional)'
                                        }
                                    >
                                        <input
                                            type="text"
                                            className={fieldInputClass}
                                            value={draft.notes}
                                            placeholder={
                                                draft.status === 'revision'
                                                    ? 'Jelaskan bagian yang perlu diperbaiki penghuni...'
                                                    : 'Catatan tambahan (opsional)'
                                            }
                                            onChange={(e) =>
                                                updateDraft(doc.id, {
                                                    notes: e.target.value,
                                                })
                                            }
                                        />
                                    </Field>
                                </div>
                            )}
                        </div>
                    );
                })}

                {validationError && (
                    <div role="alert" className="alert alert-error text-xs">
                        <ShieldAlert className="size-4 shrink-0" />
                        <span>{validationError}</span>
                    </div>
                )}

                {reviewableDocs.length > 0 && (
                    <div className="border-base-300 bg-base-200/40 flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3.5">
                        <div className="text-xs">
                            {hasUnsavedChanges ? (
                                <span className="text-warning font-semibold">
                                    Terdapat perubahan pemeriksaan yang belum
                                    disimpan.
                                </span>
                            ) : allReviewed ? (
                                <span className="text-base-content/75">
                                    Semua berkas sudah berstatus diperiksa. Anda
                                    tetap dapat memperbarui lalu menyimpan ulang
                                    bila diperlukan.
                                </span>
                            ) : (
                                <span className="text-base-content/75">
                                    Pilih hasil untuk semua berkas di atas, lalu
                                    simpan sekaligus.
                                </span>
                            )}
                        </div>
                        <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            onClick={requestSaveConfirmation}
                            disabled={saving}
                        >
                            {saving
                                ? 'Menyimpan...'
                                : `Simpan Pemeriksaan (${reviewableDocs.length} Dokumen)`}
                        </button>
                    </div>
                )}

                {r.agreement_accepted_at && (
                    <details className="border-success/30 bg-success/5 rounded-lg border px-3 py-2 text-xs">
                        <summary className="text-success cursor-pointer font-semibold">
                            Pernyataan Persetujuan Penghuni disetujui secara
                            digital ({formatDateTime(r.agreement_accepted_at)} ·{' '}
                            {r.agreement_clauses?.length ?? 0} butir)
                        </summary>
                        {r.agreement_clauses &&
                            r.agreement_clauses.length > 0 && (
                                <ol className="text-base-content/80 mt-2 list-decimal space-y-1 pl-4">
                                    {r.agreement_clauses.map((clause, idx) => (
                                        <li key={idx}>{clause}</li>
                                    ))}
                                </ol>
                            )}
                    </details>
                )}

                {r.documents.length > 0 && (
                    <details>
                        <summary className="text-base-content/70 cursor-pointer text-xs font-medium">
                            Riwayat seluruh versi dokumen ({r.documents.length})
                        </summary>
                        <div className="mt-2 space-y-1">
                            {r.documents.map((d) => (
                                <p key={d.id} className="text-xs">
                                    <a
                                        className="link link-primary"
                                        href={workflow.document.url(d.id)}
                                        target="_blank"
                                        rel="noreferrer"
                                    >
                                        {formatDocumentLabel(d.kind)} v
                                        {d.version}
                                    </a>{' '}
                                    ·{' '}
                                    {WORKFLOW_STATUS_LABELS[d.status] ??
                                        d.status}{' '}
                                    {d.reviewer
                                        ? `· ${d.reviewer.nama} (${formatDateTime(d.reviewed_at)})`
                                        : ''}
                                    {d.notes ? ` · ${d.notes}` : ''}
                                </p>
                            ))}
                        </div>
                    </details>
                )}
            </div>

            <Modal
                open={Boolean(previewDoc)}
                onClose={() => setPreviewDoc(null)}
                title={
                    previewDoc
                        ? `Preview · ${formatDocumentLabel(previewDoc.kind)} (v${previewDoc.doc.version})`
                        : 'Preview Dokumen'
                }
                width="max-w-4xl"
            >
                {previewDoc &&
                    (() => {
                        const inlineUrl = workflow.document.url(
                            previewDoc.doc.id,
                            {
                                query: { inline: 1 },
                            },
                        );
                        const fileKind = previewFileKind(previewDoc.doc.path);
                        return (
                            <div className="space-y-4">
                                {fileKind === 'image' ? (
                                    <div className="border-base-300 bg-base-200/40 flex justify-center rounded-xl border p-2">
                                        <img
                                            src={inlineUrl}
                                            alt={formatDocumentLabel(
                                                previewDoc.kind,
                                            )}
                                            className="max-h-[70vh] w-auto rounded-lg object-contain"
                                        />
                                    </div>
                                ) : fileKind === 'pdf' ? (
                                    <iframe
                                        src={inlineUrl}
                                        title={`Preview ${formatDocumentLabel(previewDoc.kind)}`}
                                        className="border-base-300 bg-base-100 h-[70vh] w-full rounded-xl border"
                                    />
                                ) : (
                                    <div className="border-base-300 bg-base-200/40 rounded-xl border p-6 text-center text-sm">
                                        <p>
                                            Preview langsung hanya mendukung
                                            gambar dan PDF. Silakan unduh berkas
                                            untuk membukanya.
                                        </p>
                                    </div>
                                )}
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <span className="text-base-content/70 text-xs">
                                        Status:{' '}
                                        {WORKFLOW_STATUS_LABELS[
                                            previewDoc.doc.status
                                        ] ?? previewDoc.doc.status}
                                    </span>
                                    <div className="flex gap-2">
                                        <a
                                            href={workflow.document.url(
                                                previewDoc.doc.id,
                                            )}
                                            target="_blank"
                                            rel="noreferrer"
                                            className="btn btn-outline btn-sm gap-1.5"
                                        >
                                            <Download className="size-4" />
                                            Unduh Berkas
                                        </a>
                                        <button
                                            type="button"
                                            className="btn btn-primary btn-sm"
                                            onClick={() => setPreviewDoc(null)}
                                        >
                                            Tutup Preview
                                        </button>
                                    </div>
                                </div>
                            </div>
                        );
                    })()}
            </Modal>

            <Modal
                open={confirmOpen}
                onClose={() => !saving && setConfirmOpen(false)}
                title="Konfirmasi Simpan Pemeriksaan Dokumen"
            >
                <div className="space-y-4 text-sm">
                    <p>
                        Pastikan hasil pemeriksaan berikut sudah sesuai sebelum
                        disimpan. Bila seluruh dokumen dinyatakan{' '}
                        <strong>Valid</strong>, verifikasi berkas check-in
                        dinyatakan lengkap.
                    </p>
                    <div className="border-base-300 bg-base-200/40 divide-base-300 divide-y rounded-xl border px-3">
                        {reviewableDocs.map(({ kind, doc }) => {
                            const draft = drafts[doc.id] ?? {
                                status:
                                    doc.status === 'revision'
                                        ? 'revision'
                                        : 'valid',
                                notes: doc.notes ?? '',
                            };
                            return (
                                <div key={doc.id} className="space-y-1 py-2.5">
                                    <div className="flex items-center justify-between gap-2">
                                        <span className="font-medium">
                                            {formatDocumentLabel(kind)}
                                        </span>
                                        <StatusBadge
                                            status={draft.status}
                                            label={
                                                draft.status === 'valid'
                                                    ? 'Valid'
                                                    : 'Perlu revisi'
                                            }
                                        />
                                    </div>
                                    {draft.notes.trim() !== '' && (
                                        <p className="text-base-content/75 text-xs">
                                            Catatan: {draft.notes.trim()}
                                        </p>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                    <div className="flex justify-end gap-2">
                        <button
                            type="button"
                            className="btn btn-outline btn-sm"
                            disabled={saving}
                            onClick={() => setConfirmOpen(false)}
                        >
                            Periksa Ulang
                        </button>
                        <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            disabled={saving}
                            onClick={submitAll}
                        >
                            {saving
                                ? 'Menyimpan...'
                                : 'Ya, Simpan Hasil Pemeriksaan'}
                        </button>
                    </div>
                </div>
            </Modal>
        </details>
    );
}

function AmendmentsModalsAndHistory({
    r,
    rooms,
    manager,
    canMove,
    moveOpen,
    onCloseMove,
    canReviseContract,
    contractOpen,
    onCloseContract,
}: {
    r: Registration;
    rooms: Room[];
    manager: boolean;
    canMove: boolean;
    moveOpen: boolean;
    onCloseMove: () => void;
    canReviseContract: boolean;
    contractOpen: boolean;
    onCloseContract: () => void;
}) {
    const [contractReference, setContractReference] = useState(() =>
        newReference(),
    );

    return (
        <>
            {canMove && (
                <MoveRoomModal
                    open={moveOpen}
                    onClose={onCloseMove}
                    registration={r}
                    rooms={rooms}
                />
            )}

            {canReviseContract && r.room_contract && (
                <Modal
                    open={contractOpen}
                    onClose={onCloseContract}
                    title="Revisi Anggota Kontrak Bersama"
                    width="max-w-xl"
                >
                    <div className="space-y-3">
                        <p className="border-base-300 bg-base-200/50 text-base-content/75 rounded-lg border p-3 text-xs">
                            Total kontrak{' '}
                            <strong>
                                {formatRupiah(Number(r.room_contract.total))}
                            </strong>{' '}
                            dibagi tepat kepada anggota yang disetujui. Anggota
                            yang sudah menghuni wajib mengembalikan kunci
                            sebelum dikeluarkan.
                        </p>

                        <ActionForm
                            onSuccess={() => {
                                setContractReference(newReference());
                                onCloseContract();
                            }}
                            onCancel={onCloseContract}
                            url={amendments.contract.url(r.room_contract.id)}
                            label="Sahkan revisi kontrak"
                            confirmTitle="Sahkan Revisi Kontrak Bersama?"
                            confirmMessage="Pembagian tagihan antar anggota kamar bersama akan dihitung ulang sesuai daftar terbaru."
                        >
                            <input
                                type="hidden"
                                name="reference"
                                value={contractReference}
                            />

                            <div className="space-y-1.5">
                                {r.contract_candidates?.map((candidate) => (
                                    <label
                                        key={candidate.id}
                                        className="flex items-center gap-2 text-sm"
                                    >
                                        <input
                                            className="checkbox checkbox-sm"
                                            type="checkbox"
                                            name="members[]"
                                            value={candidate.id}
                                            defaultChecked={r.room_contract?.members.includes(
                                                candidate.id,
                                            )}
                                        />
                                        {candidate.name}
                                    </label>
                                ))}
                            </div>

                            <Field
                                name="scheme"
                                label="Skema kamar anggota tersisa"
                            >
                                <select
                                    name="scheme"
                                    className={fieldInputClass}
                                    defaultValue="exclusive"
                                >
                                    <option value="exclusive">
                                        Tetap Eksklusif (kamar terkunci penuh,
                                        tagihan dibagi rata)
                                    </option>
                                    <option value="sharing">
                                        Ubah ke Sharing (tarif per slot, buka
                                        slot kosong &amp; catat refund tunai)
                                    </option>
                                </select>
                            </Field>

                            <Field
                                name="reason"
                                label="Alasan perubahan (berlaku hari ini)"
                            />

                            <Field
                                name="consent"
                                label="Persetujuan anggota dan pengelola (PDF/gambar, opsional)"
                                type="file"
                            />
                        </ActionForm>
                    </div>
                </Modal>
            )}

            {!!r.amendments?.length && (
                <details className="border-base-300 bg-base-100 rounded-xl border p-4">
                    <summary className="cursor-pointer text-sm font-semibold">
                        Riwayat mutasi / revisi kontrak ({r.amendments.length})
                    </summary>
                    <div className="mt-2 space-y-2">
                        {r.amendments.map((item) => (
                            <div
                                key={item.id}
                                className="border-base-200 space-y-1 border-b pb-2 text-sm last:border-b-0"
                            >
                                <p>
                                    {item.created_at} · {item.reason}
                                </p>
                                <div className="flex flex-wrap gap-3">
                                    <a
                                        className="link link-primary text-xs"
                                        href={amendments.document.url(item.id)}
                                        target="_blank"
                                        rel="noreferrer"
                                    >
                                        Unduh addendum tagihan
                                    </a>
                                    {manager && item.kind === 'contract' && (
                                        <a
                                            className="link link-primary text-xs"
                                            href={amendments.evidence.url(
                                                item.id,
                                            )}
                                            target="_blank"
                                            rel="noreferrer"
                                        >
                                            Bukti persetujuan
                                        </a>
                                    )}
                                </div>
                            </div>
                        ))}
                    </div>
                </details>
            )}
        </>
    );
}

function InstallmentScheduleFields({
    remainingTotal,
    initialAmount,
    onInitialAmountChange,
    terms,
    onTermsChange,
}: {
    remainingTotal: number;
    initialAmount: string;
    onInitialAmountChange: (value: string) => void;
    terms: Array<{ jatuh_tempo: string; jumlah: string }>;
    onTermsChange: (
        updater: (
            prev: Array<{ jatuh_tempo: string; jumlah: string }>,
        ) => Array<{ jatuh_tempo: string; jumlah: string }>,
    ) => void;
}) {
    const scheduleSum = terms.reduce(
        (sum, t) => sum + (Number(t.jumlah) || 0),
        0,
    );

    const splitEqually = () => {
        const count = Math.max(1, terms.length);
        const perTerm = Math.floor(remainingTotal / count);
        const remainder = remainingTotal - perTerm * count;
        onTermsChange((prev) =>
            prev.map((item, idx) => ({
                ...item,
                jumlah: String(perTerm + (idx === count - 1 ? remainder : 0)),
            })),
        );
    };

    return (
        <div className="space-y-3 pt-1">
            <Field
                label="Pembayaran awal yang wajib dipenuhi (Rp)"
                name="initial_amount"
            >
                <input
                    name="initial_amount"
                    type="number"
                    className={fieldInputClass}
                    value={initialAmount}
                    onChange={(e) => onInitialAmountChange(e.target.value)}
                />
            </Field>

            <div className="bg-base-100 flex flex-wrap items-center justify-between gap-2 rounded border px-3 py-2 text-xs">
                <span>
                    Sisa tagihan pribadi:{' '}
                    <strong>{formatRupiah(remainingTotal)}</strong> · Terjadwal
                    saat ini:{' '}
                    <strong
                        className={
                            Math.abs(scheduleSum - remainingTotal) < 1
                                ? 'text-success'
                                : 'text-warning'
                        }
                    >
                        {formatRupiah(scheduleSum)}
                    </strong>
                </span>
                <button
                    type="button"
                    className="btn btn-xs btn-outline"
                    onClick={splitEqually}
                >
                    Bagi rata ({terms.length} termin)
                </button>
            </div>

            {terms.map((item, i) => (
                <div className="grid gap-2 sm:grid-cols-2" key={i}>
                    <Field
                        name={`schedule[${i}][jatuh_tempo]`}
                        label={`Jatuh tempo termin ${i + 1}`}
                    >
                        <input
                            type="date"
                            name={`schedule[${i}][jatuh_tempo]`}
                            className={fieldInputClass}
                            value={item.jatuh_tempo}
                            onChange={(e) =>
                                onTermsChange((prev) =>
                                    prev.map((row, idx) =>
                                        idx === i
                                            ? {
                                                  ...row,
                                                  jatuh_tempo: e.target.value,
                                              }
                                            : row,
                                    ),
                                )
                            }
                        />
                    </Field>

                    <Field
                        name={`schedule[${i}][jumlah]`}
                        label={`Nominal termin ${i + 1} (Rp)`}
                    >
                        <input
                            type="number"
                            step="0.01"
                            name={`schedule[${i}][jumlah]`}
                            className={fieldInputClass}
                            value={item.jumlah}
                            onChange={(e) =>
                                onTermsChange((prev) =>
                                    prev.map((row, idx) =>
                                        idx === i
                                            ? { ...row, jumlah: e.target.value }
                                            : row,
                                    ),
                                )
                            }
                        />
                    </Field>
                </div>
            ))}

            <div className="flex gap-2">
                <button
                    type="button"
                    className="btn btn-xs btn-outline"
                    onClick={() =>
                        onTermsChange((prev) => [
                            ...prev,
                            { jatuh_tempo: '', jumlah: '' },
                        ])
                    }
                >
                    Tambah termin
                </button>
                <button
                    type="button"
                    className="btn btn-xs btn-ghost"
                    disabled={terms.length === 0}
                    onClick={() => onTermsChange((prev) => prev.slice(0, -1))}
                >
                    Kurangi termin
                </button>
            </div>
        </div>
    );
}

function OfflineFinancingSection({ r }: { r: Registration }) {
    const invoiceTotal = Number(r.tagihan?.total ?? 0);
    const alreadyPaid = Number(r.tagihan?.total_dibayar ?? 0);
    const remainingTotal = Math.max(0, invoiceTotal - alreadyPaid);

    const [open, setOpen] = useState(false);
    const [kind, setKind] = useState<
        | 'installment'
        | 'defer'
        | 'monthly'
        | 'scholarship_receivable'
        | 'period_scheme'
    >('installment');
    const [useMultiTerm, setUseMultiTerm] = useState(false);
    const [initialAmount, setInitialAmount] = useState(
        alreadyPaid > 0 ? '0' : '1000000',
    );
    const [remainingDueDate, setRemainingDueDate] = useState('');
    const [monthlyAmount, setMonthlyAmount] = useState('250000');
    const [monthsCount, setMonthsCount] = useState('1');
    const [periodUnit, setPeriodUnit] = useState<'month' | 'semester' | 'year'>(
        'month',
    );
    const [periodAmount, setPeriodAmount] = useState('1000000');
    const [sponsorName, setSponsorName] = useState(
        'Beasiswa Internasional UNAND',
    );
    const [terms, setTerms] = useState<
        Array<{ jatuh_tempo: string; jumlah: string }>
    >([
        { jatuh_tempo: '', jumlah: '' },
        { jatuh_tempo: '', jumlah: '' },
    ]);

    const activeCustomDecision = r.decisions.find(
        (d) =>
            [
                'installment',
                'defer',
                'monthly',
                'scholarship_receivable',
                'period_scheme',
            ].includes(d.kind) && ['pending', 'approved'].includes(d.status),
    );

    if (
        !r.tagihan ||
        r.completed_at ||
        r.keys_returned_at ||
        r.ended_at ||
        r.is_kipk ||
        ['rejected', 'cancelled'].includes(r.status) ||
        (remainingTotal <= 0 && !activeCustomDecision)
    ) {
        return null;
    }

    const parsedInitial = Math.max(0, Number(initialAmount) || 0);
    const remainingReceivable = Math.max(0, remainingTotal - parsedInitial);

    return (
        <>
            <div
                id="atur-skema"
                className="border-base-300 bg-base-100 flex flex-wrap items-center justify-between gap-4 rounded-xl border p-4"
            >
                <div className="min-w-0 flex-1 space-y-0.5">
                    <p className="text-sm font-semibold">
                        Mengatur Metode &amp; Skema Pencicilan / Pembayaran
                    </p>
                    <p className="text-base-content/70 text-xs">
                        {activeCustomDecision
                            ? `Skema aktif saat ini: ${DECISION_LABELS[activeCustomDecision.kind] ?? activeCustomDecision.kind}. Anda dapat mengubah ulang skema bila diperlukan.`
                            : 'Atur skema pencicilan (pembayaran awal + batas pelunasan piutang), skema bulanan, penundaan (0 DP), atau skema beasiswa/periode setelah disetujui.'}
                    </p>
                </div>
                <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    className="shrink-0 gap-1.5"
                    onClick={() => setOpen(true)}
                >
                    <SlidersHorizontal className="size-3.5" aria-hidden="true" />
                    Atur Metode &amp; Skema Pembayaran
                </Button>
            </div>

            <Modal
                open={open}
                onClose={() => setOpen(false)}
                title="Mengatur Metode & Skema Pencicilan / Pembayaran"
                width="max-w-2xl"
            >
                <div className="space-y-3">
                    <p className="border-base-300 bg-base-200/50 text-base-content/75 rounded-lg border p-3 text-xs">
                        Gunakan formulir ini ketika calon penghuni mengajukan
                        keringanan pencicilan ke kantor pengelola (setelah
                        disetujui Pimpinan), meminta perubahan skema menjadi
                        bulanan, atau konfigurasi pembayaran penghuni
                        Internasional / S2 / S3.
                    </p>
                    <ActionForm
                        url={workflow.requestDecision.url(r.id)}
                        label="Simpan Metode & Skema Tagihan"
                        confirmTitle="Simpan Perubahan Skema Tagihan?"
                        confirmMessage="Tagihan dan jadwal pembayaran penghuni akan langsung diperbarui sesuai skema yang Anda tetapkan."
                        onSuccess={() => setOpen(false)}
                        onCancel={() => setOpen(false)}
                    >
                        <input
                            type="hidden"
                            name="offline_approval"
                            value="1"
                        />
                        <input type="hidden" name="status" value="approved" />
                        <div className="grid gap-3 sm:grid-cols-2">
                            <Field
                                label="Metode / Skema Pembayaran"
                                name="kind"
                            >
                                <select
                                    name="kind"
                                    className={fieldInputClass}
                                    value={kind}
                                    onChange={(e) => {
                                        const nextKind = e.target
                                            .value as typeof kind;
                                        setKind(nextKind);
                                        if (nextKind === 'defer') {
                                            setInitialAmount('0');
                                        }
                                    }}
                                >
                                    <option value="installment">
                                        Cicilan (Pembayaran Awal + Piutang Sisa
                                        Tagihan)
                                    </option>
                                    <option value="monthly">
                                        Bulanan (Ubah Tagihan Menjadi Per Bulan)
                                    </option>
                                    <option value="defer">
                                        Penundaan Pembayaran (0 DP)
                                    </option>
                                    <option value="scholarship_receivable">
                                        Beasiswa Internasional / S2 / S3 (Masuk
                                        Piutang Beasiswa)
                                    </option>
                                    <option value="period_scheme">
                                        Skema Periode Non-Beasiswa (Per Bulan /
                                        6 Bulan / Tahun)
                                    </option>
                                </select>
                            </Field>
                            <Field
                                label="Dasar persetujuan / keterangan"
                                name="approval_basis"
                            />
                        </div>

                        {kind === 'installment' && (
                            <div className="space-y-3 pt-1">
                                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                    <span className="font-medium">
                                        {alreadyPaid > 0 ? (
                                            <>
                                                Total tagihan:{' '}
                                                <strong>
                                                    {formatRupiah(invoiceTotal)}
                                                </strong>{' '}
                                                · Sudah dibayar:{' '}
                                                <strong className="text-success">
                                                    {formatRupiah(alreadyPaid)}
                                                </strong>{' '}
                                                · Sisa tagihan:{' '}
                                                <strong>
                                                    {formatRupiah(
                                                        remainingTotal,
                                                    )}
                                                </strong>
                                            </>
                                        ) : (
                                            <>
                                                Total tagihan saat ini:{' '}
                                                <strong>
                                                    {formatRupiah(
                                                        remainingTotal,
                                                    )}
                                                </strong>
                                            </>
                                        )}
                                    </span>
                                    <button
                                        type="button"
                                        className="btn btn-ghost btn-xs text-primary"
                                        onClick={() =>
                                            setUseMultiTerm((prev) => !prev)
                                        }
                                    >
                                        {useMultiTerm
                                            ? 'Gunakan Mode Cepat (Pembayaran Awal + Batas Pelunasan)'
                                            : 'Atur Lebih dari 2 Termin'}
                                    </button>
                                </div>
                                {!useMultiTerm ? (
                                    <>
                                        <div className="grid gap-3 sm:grid-cols-2">
                                            <Field
                                                label={
                                                    alreadyPaid > 0
                                                        ? 'Tambahan pembayaran awal sekarang (Rp)'
                                                        : 'Jumlah pembayaran awal yang disepakati (Rp)'
                                                }
                                                name="initial_amount"
                                            >
                                                <input
                                                    name="initial_amount"
                                                    type="number"
                                                    min="0"
                                                    max={remainingTotal}
                                                    className={fieldInputClass}
                                                    value={initialAmount}
                                                    onChange={(e) =>
                                                        setInitialAmount(
                                                            e.target.value,
                                                        )
                                                    }
                                                    required
                                                />
                                            </Field>
                                            <Field
                                                label="Batas waktu pelunasan sisa tagihan"
                                                name="remaining_due_date"
                                            >
                                                <input
                                                    name="remaining_due_date"
                                                    type="date"
                                                    className={fieldInputClass}
                                                    value={remainingDueDate}
                                                    onChange={(e) =>
                                                        setRemainingDueDate(
                                                            e.target.value,
                                                        )
                                                    }
                                                    required
                                                />
                                            </Field>
                                        </div>
                                        <div className="border-base-300 bg-base-100 space-y-1 rounded-lg border px-3 py-2 text-xs">
                                            <p>
                                                {alreadyPaid > 0
                                                    ? 'Tambahan wajib dibayar sekarang:'
                                                    : 'Tagihan awal wajib dibayar:'}{' '}
                                                <strong>
                                                    {formatRupiah(
                                                        parsedInitial,
                                                    )}
                                                </strong>{' '}
                                                · Sisa tagihan masuk ke piutang
                                                penghuni:{' '}
                                                <strong className="text-primary">
                                                    {formatRupiah(
                                                        remainingReceivable,
                                                    )}
                                                </strong>
                                            </p>
                                            {alreadyPaid > 0 && (
                                                <p className="text-base-content/70">
                                                    Isi <strong>0</strong> bila
                                                    pembayaran{' '}
                                                    {formatRupiah(alreadyPaid)}{' '}
                                                    yang sudah masuk sudah cukup
                                                    sebagai uang muka agar
                                                    penghuni langsung siap
                                                    check-in dan sisa{' '}
                                                    {formatRupiah(
                                                        remainingTotal,
                                                    )}{' '}
                                                    dicatat sebagai piutang
                                                    cicilan.
                                                </p>
                                            )}
                                        </div>
                                    </>
                                ) : (
                                    <InstallmentScheduleFields
                                        remainingTotal={remainingTotal}
                                        initialAmount={initialAmount}
                                        onInitialAmountChange={setInitialAmount}
                                        terms={terms}
                                        onTermsChange={setTerms}
                                    />
                                )}
                            </div>
                        )}

                        {kind === 'monthly' && (
                            <div className="grid gap-3 pt-1 sm:grid-cols-2">
                                <Field
                                    label="Harga bulanan yang disepakati (Rp / bulan)"
                                    name="monthly_amount"
                                >
                                    <input
                                        name="monthly_amount"
                                        type="number"
                                        min="1"
                                        className={fieldInputClass}
                                        value={monthlyAmount}
                                        onChange={(e) =>
                                            setMonthlyAmount(e.target.value)
                                        }
                                        required
                                    />
                                </Field>
                                <Field
                                    label="Jumlah bulan ditagihkan"
                                    name="months_count"
                                >
                                    <input
                                        name="months_count"
                                        type="number"
                                        min="1"
                                        max="12"
                                        className={fieldInputClass}
                                        value={monthsCount}
                                        onChange={(e) =>
                                            setMonthsCount(e.target.value)
                                        }
                                        required
                                    />
                                </Field>
                            </div>
                        )}

                        {kind === 'defer' && (
                            <div className="grid gap-3 pt-1 sm:grid-cols-2">
                                <input
                                    type="hidden"
                                    name="initial_amount"
                                    value="0"
                                />
                                <Field
                                    label="Batas waktu pelunasan tagihan"
                                    name="remaining_due_date"
                                >
                                    <input
                                        name="remaining_due_date"
                                        type="date"
                                        className={fieldInputClass}
                                        value={remainingDueDate}
                                        onChange={(e) =>
                                            setRemainingDueDate(e.target.value)
                                        }
                                        required
                                    />
                                </Field>
                            </div>
                        )}

                        {kind === 'scholarship_receivable' && (
                            <div className="space-y-2 pt-1">
                                <Field
                                    label="Nama beasiswa / penanggung piutang"
                                    name="sponsor_name"
                                >
                                    <input
                                        name="sponsor_name"
                                        type="text"
                                        className={fieldInputClass}
                                        value={sponsorName}
                                        onChange={(e) =>
                                            setSponsorName(e.target.value)
                                        }
                                        required
                                    />
                                </Field>
                                <p className="text-base-content/70 text-xs">
                                    Seluruh nilai tagihan akan dimasukkan ke
                                    daftar piutang beasiswa agar penghuni dapat
                                    langsung menempati kamar dan check-in.
                                </p>
                            </div>
                        )}

                        {kind === 'period_scheme' && (
                            <div className="grid gap-3 pt-1 sm:grid-cols-2">
                                <Field
                                    label="Pilihan periode pembayaran"
                                    name="period_unit"
                                >
                                    <select
                                        name="period_unit"
                                        className={fieldInputClass}
                                        value={periodUnit}
                                        onChange={(e) =>
                                            setPeriodUnit(
                                                e.target
                                                    .value as typeof periodUnit,
                                            )
                                        }
                                    >
                                        <option value="month">Per Bulan</option>
                                        <option value="semester">
                                            Per 6 Bulan (Semester)
                                        </option>
                                        <option value="year">Per Tahun</option>
                                    </select>
                                </Field>
                                <Field
                                    label="Harga sesuai periode tersebut (Rp)"
                                    name="period_amount"
                                >
                                    <input
                                        name="period_amount"
                                        type="number"
                                        min="1"
                                        className={fieldInputClass}
                                        value={periodAmount}
                                        onChange={(e) =>
                                            setPeriodAmount(e.target.value)
                                        }
                                        required
                                    />
                                </Field>
                            </div>
                        )}
                    </ActionForm>
                </div>
            </Modal>
        </>
    );
}

function FinancingTermsForm({
    decision,
    tagihan,
    manager,
    leader,
}: {
    decision: Decision;
    tagihan?: Invoice;
    manager?: boolean;
    leader?: boolean;
}) {
    const conditional =
        decision.status === 'pending' &&
        ['installment', 'defer'].includes(decision.kind) &&
        Boolean(leader) &&
        !manager;
    const offlineManagerApproval =
        decision.status === 'pending' &&
        ['installment', 'defer'].includes(decision.kind) &&
        Boolean(manager);
    const configuring = Boolean(decision.terms?.requires_configuration);
    const remainingTotal = Math.max(
        0,
        Number(tagihan?.total ?? 0) - Number(tagihan?.total_dibayar ?? 0),
    );

    const [outcome, setOutcome] = useState<'approved' | 'rejected'>('approved');
    const [initialAmount, setInitialAmount] = useState('0');
    const [terms, setTerms] = useState<
        Array<{ jatuh_tempo: string; jumlah: string }>
    >([
        { jatuh_tempo: '', jumlah: '' },
        { jatuh_tempo: '', jumlah: '' },
    ]);

    return (
        <div className="border-base-200 bg-base-200/30 mt-3 rounded-lg border p-3">
            <ActionForm
                url={workflow.decide.url(decision.id)}
                label={
                    configuring
                        ? 'Tetapkan skema pembiayaan'
                        : 'Simpan keputusan'
                }
                confirmTitle={
                    outcome === 'rejected'
                        ? 'Tolak Permohonan Pembiayaan?'
                        : configuring
                          ? 'Tetapkan Jadwal Pembiayaan?'
                          : 'Simpan Keputusan Pimpinan?'
                }
                confirmMessage={
                    outcome === 'rejected'
                        ? 'Permohonan keringanan ini akan ditolak dan penghuni diwajibkan mengikuti ketentuan tagihan standar.'
                        : undefined
                }
            >
                {offlineManagerApproval && (
                    <input type="hidden" name="offline_approval" value="1" />
                )}
                <div className="grid gap-3 sm:grid-cols-2">
                    <Field label="Keputusan" name="status">
                        <select
                            name="status"
                            className={fieldInputClass}
                            value={outcome}
                            onChange={(e) =>
                                setOutcome(
                                    e.target.value as 'approved' | 'rejected',
                                )
                            }
                        >
                            <option value="approved">Setujui</option>
                            {!configuring && (
                                <option value="rejected">Tolak</option>
                            )}
                        </select>
                    </Field>

                    <Field
                        label={
                            offlineManagerApproval
                                ? 'Dasar persetujuan Pimpinan (offline)'
                                : 'Dasar keputusan'
                        }
                        name="notes"
                    />
                </div>

                {conditional && (
                    <p className="text-info text-xs">
                        ACC bersyarat pimpinan. Pengelola kemudian menetapkan
                        termin, dan penghuni mengunggah perjanjian pembiayaan.
                    </p>
                )}

                {outcome === 'approved' &&
                    !conditional &&
                    decision.kind !== 'transfer_permission' && (
                        <InstallmentScheduleFields
                            remainingTotal={remainingTotal}
                            initialAmount={initialAmount}
                            onInitialAmountChange={setInitialAmount}
                            terms={terms}
                            onTermsChange={setTerms}
                        />
                    )}
            </ActionForm>
        </div>
    );
}

export default function RegistrationDetailCard({
    r,
    manager,
    finance = false,
    leader,
    rooms,
    role,
}: {
    r: Registration;
    manager: boolean;
    finance?: boolean;
    leader: boolean;
    rooms: Room[];
    role?: string;
}) {
    const [moveOpen, setMoveOpen] = useState(false);
    const [contractOpen, setContractOpen] = useState(false);
    const [returnKeysOpen, setReturnKeysOpen] = useState(false);
    const [disburseOpen, setDisburseOpen] = useState(false);
    const [statusModalOpen, setStatusModalOpen] = useState(false);

    const canChangeStatus =
        manager &&
        !r.completed_at &&
        !r.checked_in_at &&
        !r.keys_returned_at &&
        !r.ended_at;
    const canMove = Boolean(
        r.can_operate &&
        (r.reserved_room || r.checked_in_at) &&
        !r.keys_returned_at &&
        !r.ended_at &&
        ((r.billing_basis !== 'room' && !r.room_contract_id) || manager),
    );
    const canReviseContract = Boolean(manager && r.room_contract && !r.ended_at);
    const canReturnKeys = Boolean(
        r.can_operate && r.completed_at && !r.keys_returned_at && !r.ended_at,
    );
    const canDisburseKipk = Boolean(manager && r.is_kipk && !r.kipk_disbursed_at);

    const hasHeaderActions =
        canMove ||
        canReviseContract ||
        canChangeStatus ||
        canReturnKeys ||
        canDisburseKipk;

    const activeDecisions = r.decisions.filter(
        (d) => d.status !== 'superseded',
    );
    const supersededDecisions = r.decisions.filter(
        (d) => d.status === 'superseded',
    );

    const latestDocuments = r.documents.filter(
        (d) =>
            !r.documents.some(
                (other) => other.kind === d.kind && other.version > d.version,
            ),
    );

    const requiredDocumentKinds: string[] = [
        ...new Set([
            ...(r.policy?.settings.documents ?? []),
            ...r.decisions
                .filter(
                    (d) =>
                        d.status === 'approved' &&
                        !d.terms?.requires_configuration,
                )
                .map((d) => d.terms?.agreement_kind)
                .filter((kind): kind is string => Boolean(kind)),
        ]),
    ];

    const statusBadgeValue = r.keys_returned_at
        ? 'kembali'
        : r.ended_at
          ? 'selesai'
          : r.checked_in_at
            ? 'aktif'
            : r.completed_at
              ? 'selesai'
              : r.allocation_status || r.status;
    const statusLabel = r.keys_returned_at
        ? 'Kunci telah kembali'
        : r.ended_at
          ? 'Masa sewa selesai'
          : r.checked_in_at
            ? 'Sudah check-in'
            : r.completed_at
              ? 'Histori hunian'
              : (WORKFLOW_STATUS_LABELS[r.allocation_status] ??
                WORKFLOW_STATUS_LABELS[r.status] ??
                r.status);

    const checkInBlockers = r.check_in_blockers ?? r.blockers;

    const goInspectionStatus = r.checkout_request?.inspection?.status;
    const blockedReturnByInspection =
        r.workflow_version === 2 && goInspectionStatus !== 'selesai';

    const pendingPayments = (r.tagihan?.pembayaran ?? []).filter(
        (p) => p.status === 'menunggu_verifikasi',
    );
    const hasPersonalBalance = r.tagihan
        ? Number(r.tagihan.total) - Number(r.tagihan.total_dibayar) > 0
        : false;
    const hasSponsorBalance = r.tagihan
        ? Number(r.tagihan.sponsor_total) - Number(r.tagihan.sponsor_paid) > 0
        : false;
    const needsPaymentVerification =
        finance &&
        Boolean(r.tagihan) &&
        !r.keys_returned_at &&
        r.status !== 'rejected' &&
        r.status !== 'cancelled' &&
        (pendingPayments.length > 0 ||
            hasPersonalBalance ||
            hasSponsorBalance ||
            r.blockers.some((issue) =>
                issue.toLowerCase().includes('pembayaran'),
            ));
    const verifikasiPembayaranUrl =
        role === 'admin_layanan'
            ? adminLayananVerifikasiPembayaran.url({
                  query: { search: r.student_profile.user.nim_nip },
              })
            : adminVerifikasiPembayaran.url({
                  query: { search: r.student_profile.user.nim_nip },
              });

    const hasUploadedPaymentProof = (r.tagihan?.pembayaran ?? []).some(
        (p) => p.status === 'menunggu_verifikasi' || p.status === 'lunas',
    );

    return (
        <WorkflowPanel
            title={`${r.student_profile.user.nama} · ${r.student_profile.user.nim_nip}`}
        >
            {/* Header Summary (Read-only Status Metadata vs Unified Action Toolbar) */}
            <div className="border-base-200 flex flex-col gap-4 border-b pb-4 lg:flex-row lg:items-start lg:justify-between">
                <div className="min-w-0 space-y-2.5">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="bg-base-200/80 text-base-content/80 rounded-md px-2.5 py-0.5 font-medium select-none">
                            {r.policy
                                ? (CATEGORY_LABELS[r.policy.category] ??
                                  r.policy.category)
                                : 'Pendaftaran historis'}
                        </span>

                        <InfoChip tone={resolveStatusTone(statusBadgeValue)}>
                            {statusLabel}
                        </InfoChip>

                        {r.policy && (
                            <span className="text-base-content/55">
                                Kebijakan v{r.policy.version}
                            </span>
                        )}
                    </div>

                    <div className="text-base-content/85 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                        <span className="inline-flex items-center gap-1.5 font-medium">
                            <BedDouble
                                className="text-base-content/55 size-4 shrink-0"
                                aria-hidden="true"
                            />
                            {r.reserved_room
                                ? `${r.reserved_room.lantai.gedung.nama_gedung} · Kamar ${r.reserved_room.nomor_kamar}`
                                : r.is_kipk
                                  ? 'Menunggu alokasi kamar KIP-K'
                                  : 'Belum mendapat kamar'}
                        </span>

                        {r.starts_at && r.ends_at && (
                            <span className="text-base-content/65 inline-flex items-center gap-1.5 text-xs">
                                <CalendarRange
                                    className="size-3.5 shrink-0"
                                    aria-hidden="true"
                                />
                                {formatDate(r.starts_at)} s.d.{' '}
                                {formatDate(r.ends_at)}
                            </span>
                        )}
                    </div>

                    {r.checkin_classification && (
                        <p className="text-base-content/65 text-xs">
                            Klasifikasi saat check-in:{' '}
                            <span className="text-base-content/90 font-medium capitalize">
                                {r.checkin_classification}
                            </span>
                        </p>
                    )}
                </div>

                {hasHeaderActions && (
                    <div className="flex flex-wrap items-center gap-2 lg:justify-end">
                        {canMove && (
                            <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                className="gap-1.5"
                                onClick={() => setMoveOpen(true)}
                            >
                                <ArrowLeftRight
                                    className="size-3.5"
                                    aria-hidden="true"
                                />
                                Pindah kamar / gedung
                            </Button>
                        )}
                        {canReviseContract && (
                            <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                className="gap-1.5"
                                onClick={() => setContractOpen(true)}
                            >
                                <Users
                                    className="size-3.5"
                                    aria-hidden="true"
                                />
                                Revisi anggota kontrak bersama
                            </Button>
                        )}
                        {canChangeStatus && (
                            <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                className="gap-1.5"
                                onClick={() => setStatusModalOpen(true)}
                            >
                                <RefreshCw
                                    className="size-3.5"
                                    aria-hidden="true"
                                />
                                Ubah Status Pengajuan
                            </Button>
                        )}
                        {canReturnKeys && (
                            <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                className="gap-1.5"
                                onClick={() => setReturnKeysOpen(true)}
                            >
                                <KeyRound
                                    className="size-3.5"
                                    aria-hidden="true"
                                />
                                Pengembalian kunci
                            </Button>
                        )}
                        {canDisburseKipk && (
                            <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                className="gap-1.5"
                                onClick={() => setDisburseOpen(true)}
                            >
                                <Wallet
                                    className="size-3.5"
                                    aria-hidden="true"
                                />
                                Catat pencairan KIP-K
                            </Button>
                        )}
                    </div>
                )}
            </div>

            {/* Read-only Status & Notice Callouts */}
            {r.tagihan &&
                Number(r.tagihan.total_dibayar) > Number(r.tagihan.total) && (
                    <InfoCallout tone="info" title="Kelebihan Pembayaran">
                        Kredit lebih bayar:{' '}
                        <strong>
                            {formatRupiah(
                                Number(r.tagihan.total_dibayar) -
                                    Number(r.tagihan.total),
                            )}
                        </strong>
                        . Penyelesaian melalui bagian keuangan.
                    </InfoCallout>
                )}

            {r.ended_at && !r.keys_returned_at && (
                <InfoCallout tone="neutral" title="Masa Tinggal Selesai">
                    Masa sewa telah berakhir dan kamar otomatis dikembalikan ke
                    status kosong.
                </InfoCallout>
            )}

            {!r.ended_at && checkInBlockers.length > 0 && (
                <InfoCallout tone="warning" title="Kendala Persyaratan Check-in">
                    <p className="font-semibold">
                        Kendala Persyaratan Check-in:
                    </p>
                    <ul className="mt-1 list-disc space-y-0.5 pl-5">
                        {checkInBlockers.map((issue) => (
                            <li key={issue}>{issue}</li>
                        ))}
                    </ul>
                </InfoCallout>
            )}

            {!r.completed_at && !r.ended_at && checkInBlockers.length === 0 && (
                <InfoCallout tone="success" title="Status Kesiapan Check-in">
                    {r.rate_unit === 'day'
                        ? 'Siap check-in. Hunian aktif setelah petugas memeriksa bukti bayar dan menyerahkan kunci.'
                        : 'Siap check-in. Hunian aktif setelah petugas memeriksa berkas asli dan menyerahkan kunci.'}
                </InfoCallout>
            )}

            {r.is_kipk && !r.kipk_disbursed_at && (
                <InfoCallout tone="info" title="Informasi KIP-K">
                    KIP-K: pembayaran menunggu pencairan; kewajiban tetap
                    tercatat.
                </InfoCallout>
            )}

            {r.end_notified_at && !r.keys_returned_at && !r.ended_at && (
                <InfoCallout tone="warning" title="Masa Tinggal Berakhir">
                    Masa tinggal berakhir. Tunggu pengembalian kunci dan
                    pemeriksaan fisik sebelum melepas kamar.
                </InfoCallout>
            )}

            {/* Financial Summary Card */}
            {r.tagihan && (
                <div className="bg-base-200/35 border-base-300 space-y-3 rounded-xl border p-4 text-sm">
                    <div className="grid gap-3 sm:grid-cols-2">
                        <div className="space-y-0.5">
                            <span className="text-base-content/60 block text-xs">
                                Kewajiban pribadi
                            </span>
                            <p>
                                <strong>
                                    {formatRupiah(Number(r.tagihan.total))}
                                </strong>{' '}
                                <span className="text-base-content/60">
                                    · Dibayar{' '}
                                </span>
                                <strong className="text-success">
                                    {formatRupiah(
                                        Number(r.tagihan.total_dibayar),
                                    )}
                                </strong>
                            </p>
                        </div>
                        <div className="space-y-0.5">
                            <span className="text-base-content/60 block text-xs">
                                Kewajiban institusi
                            </span>
                            <p>
                                <strong>
                                    {formatRupiah(
                                        Number(r.tagihan.sponsor_total),
                                    )}
                                </strong>{' '}
                                <span className="text-base-content/60">
                                    · Dibayar{' '}
                                </span>
                                <strong>
                                    {formatRupiah(
                                        Number(r.tagihan.sponsor_paid),
                                    )}
                                </strong>
                            </p>
                        </div>
                    </div>
                    {needsPaymentVerification && (
                        <div className="border-base-300 flex flex-wrap items-center justify-between gap-3 border-t pt-3">
                            <div className="text-xs">
                                {pendingPayments.length > 0 ? (
                                    <span className="text-primary font-semibold">
                                        {pendingPayments.length} bukti transfer
                                        menunggu verifikasi
                                        {pendingPayments[0]?.kode_transaksi
                                            ? ` (${pendingPayments[0].kode_transaksi})`
                                            : ''}
                                        .
                                    </span>
                                ) : (
                                    <span className="text-base-content/75">
                                        Menunggu pembayaran / verifikasi oleh
                                        pengelola.
                                    </span>
                                )}
                            </div>
                            <Link
                                href={verifikasiPembayaranUrl}
                                className="btn btn-primary btn-sm shrink-0 gap-1.5"
                            >
                                <CreditCard
                                    className="size-3.5"
                                    aria-hidden="true"
                                />
                                Verifikasi Pembayaran
                                <ArrowRight
                                    className="size-3.5"
                                    aria-hidden="true"
                                />
                            </Link>
                        </div>
                    )}
                </div>
            )}

            {/* Payment Proofs Section */}
            {(r.rate_unit === 'day' ||
                (r.tagihan?.pembayaran?.length ?? 0) > 0) && (
                <details
                    className="border-base-300 bg-base-100 rounded-xl border p-4"
                    open
                >
                    <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2 text-sm font-semibold">
                        <span>
                            {r.rate_unit === 'day'
                                ? 'Cek Bukti Pembayaran (Pengganti Verifikasi Berkas Sewa Harian)'
                                : `Bukti Pembayaran Penghuni (${r.tagihan?.pembayaran?.length ?? 0})`}
                        </span>
                        {hasUploadedPaymentProof ? (
                            <InfoChip tone="success">
                                Bukti bayar terunggah
                            </InfoChip>
                        ) : (
                            <InfoChip tone="warning">
                                Belum ada bukti bayar
                            </InfoChip>
                        )}
                    </summary>
                    <div className="mt-3 space-y-2.5 text-sm">
                        {(r.tagihan?.pembayaran ?? []).length === 0 ? (
                            <p className="text-base-content/70 text-xs">
                                Penghuni belum mengunggah bukti pembayaran.
                            </p>
                        ) : (
                            (r.tagihan?.pembayaran ?? []).map((p) => (
                                <div
                                    key={p.id}
                                    className="border-base-200 flex flex-wrap items-center justify-between gap-3 border-b pb-3 last:border-b-0 last:pb-0"
                                >
                                    <div className="min-w-0 space-y-0.5">
                                        <p className="font-medium">
                                            {p.kode_transaksi} ·{' '}
                                            <strong>
                                                {formatRupiah(
                                                    Number(p.nominal),
                                                )}
                                            </strong>
                                        </p>
                                        <p className="text-base-content/65 text-xs">
                                            Status:{' '}
                                            {p.status === 'lunas'
                                                ? 'Lunas (Terverifikasi)'
                                                : p.status ===
                                                    'menunggu_verifikasi'
                                                  ? 'Bukti Bayar Terunggah (Siap Diperiksa)'
                                                  : p.status}
                                            {p.tanggal_bayar
                                                ? ` · Tanggal bayar: ${formatDateTime(p.tanggal_bayar)}`
                                                : ''}
                                        </p>
                                    </div>
                                    <a
                                        href={pembayaranBukti.url(p.id)}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="btn btn-outline btn-primary btn-sm shrink-0 gap-1.5"
                                    >
                                        <Eye
                                            className="size-3.5"
                                            aria-hidden="true"
                                        />
                                        Cek / Unduh Bukti Bayar
                                    </a>
                                </div>
                            ))
                        )}
                    </div>
                </details>
            )}

            {r.workflow_version === 2 &&
                (r.rate_unit !== 'day' || r.documents.length > 0) && (
                    <DocumentReviewSection
                        r={r}
                        requiredDocumentKinds={requiredDocumentKinds}
                        latestDocuments={latestDocuments}
                    />
                )}

            {manager && <OfflineFinancingSection r={r} />}

            {r.decisions.length > 0 &&
                (!r.completed_at ||
                    r.decisions.some((d) => d.terms?.amendment_id)) &&
                r.tagihan && (
                    <details
                        className="border-base-300 bg-base-100 rounded-xl border p-4"
                        open={activeDecisions.some(
                            (d) =>
                                d.status === 'pending' ||
                                Boolean(d.terms?.requires_configuration),
                        )}
                    >
                        <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2 text-sm font-semibold">
                            <span>
                                Keputusan pembiayaan ({activeDecisions.length}{' '}
                                aktif
                                {supersededDecisions.length > 0
                                    ? ` · ${supersededDecisions.length} riwayat`
                                    : ''}
                                )
                            </span>
                            {activeDecisions.some(
                                (d) => d.status === 'pending',
                            ) && (
                                <InfoChip tone="warning">
                                    Perlu Tindakan
                                </InfoChip>
                            )}
                        </summary>

                        <div className="mt-3 space-y-4">
                            {activeDecisions.map((d) => (
                                <div
                                    className="border-base-200 border-b pb-3 last:border-b-0"
                                    key={d.id}
                                >
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <p className="font-medium">
                                            {DECISION_LABELS[d.kind] ?? d.kind}
                                        </p>
                                        <InfoChip
                                            tone={resolveStatusTone(d.status)}
                                        >
                                            {WORKFLOW_STATUS_LABELS[d.status] ??
                                                d.status}
                                        </InfoChip>
                                    </div>

                                    {d.reason && (
                                        <p className="text-base-content/80 mt-1 text-sm">
                                            Alasan: {d.reason}
                                        </p>
                                    )}

                                    {d.terms?.notes && (
                                        <p className="text-base-content/75 mt-1 text-xs">
                                            Catatan keputusan: {d.terms.notes}
                                        </p>
                                    )}

                                    {d.status === 'approved' &&
                                        d.terms?.requires_configuration && (
                                            <p className="text-warning mt-1 text-sm font-medium">
                                                Menunggu pengaturan jadwal
                                                termin oleh pengelola.
                                            </p>
                                        )}

                                    {d.status === 'approved' &&
                                        d.terms?.requires_configuration &&
                                        manager && (
                                            <FinancingTermsForm
                                                decision={d}
                                                tagihan={r.tagihan}
                                                manager={manager}
                                                leader={leader}
                                            />
                                        )}

                                    {d.terms?.schedule &&
                                        d.terms.schedule.length > 0 && (
                                            <div className="mt-2 space-y-1 text-xs">
                                                {d.terms.schedule.map(
                                                    (term, i) => (
                                                        <p key={i}>
                                                            Termin {i + 1}:{' '}
                                                            {term.jatuh_tempo} ·{' '}
                                                            {formatRupiah(
                                                                Number(
                                                                    term.jumlah,
                                                                ),
                                                            )}
                                                        </p>
                                                    ),
                                                )}
                                            </div>
                                        )}

                                    {d.status === 'pending' &&
                                        (manager ||
                                            (leader &&
                                                [
                                                    'installment',
                                                    'defer',
                                                ].includes(d.kind))) && (
                                            <FinancingTermsForm
                                                decision={d}
                                                tagihan={r.tagihan}
                                                manager={manager}
                                                leader={leader}
                                            />
                                        )}
                                </div>
                            ))}

                            {supersededDecisions.length > 0 && (
                                <details className="bg-base-200/40 border-base-300 rounded-lg border p-2.5 text-xs">
                                    <summary className="text-base-content/70 cursor-pointer font-medium">
                                        Lihat riwayat skema sebelumnya (
                                        {supersededDecisions.length})
                                    </summary>
                                    <div className="mt-2 space-y-2">
                                        {supersededDecisions.map((d) => (
                                            <div
                                                key={d.id}
                                                className="border-base-300/70 flex flex-wrap items-center justify-between gap-2 border-b pb-1.5 last:border-b-0"
                                            >
                                                <div>
                                                    <span className="font-medium">
                                                        {DECISION_LABELS[
                                                            d.kind
                                                        ] ?? d.kind}
                                                    </span>
                                                    {d.reason && (
                                                        <span className="text-base-content/65 ml-1.5">
                                                            · {d.reason}
                                                        </span>
                                                    )}
                                                </div>
                                                <InfoChip tone="neutral">
                                                    Digantikan
                                                </InfoChip>
                                            </div>
                                        ))}
                                    </div>
                                </details>
                            )}
                        </div>
                    </details>
                )}

            {r.cash_refunds && r.cash_refunds.length > 0 && (
                <details
                    className="border-base-300 bg-base-100 rounded-xl border p-4"
                    open
                >
                    <summary className="cursor-pointer text-sm font-semibold">
                        Refund Tunai Kelebihan Bayar ({r.cash_refunds.length})
                    </summary>
                    <div className="mt-3 space-y-3">
                        {r.cash_refunds.map((refund) => (
                            <div
                                key={refund.id}
                                className="border-base-200 space-y-2 border-b pb-3 text-sm last:border-b-0"
                            >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <span className="font-semibold">
                                        {formatRupiah(Number(refund.amount))}
                                    </span>
                                    <InfoChip
                                        tone={
                                            refund.status === 'returned'
                                                ? 'success'
                                                : 'warning'
                                        }
                                    >
                                        {refund.status === 'returned'
                                            ? 'Sudah Dikembalikan Tunai'
                                            : 'Perlu Dikembalikan (Tunai)'}
                                    </InfoChip>
                                </div>
                                {refund.notes && (
                                    <p className="text-base-content/75 text-xs">
                                        Catatan: {refund.notes}
                                    </p>
                                )}
                                {refund.status === 'returned' && (
                                    <p className="text-base-content/75 text-xs">
                                        Diterima oleh {refund.recipient_name} ·{' '}
                                        {refund.returned_at?.slice(0, 16)}
                                    </p>
                                )}
                                {manager && refund.status === 'due' && (
                                    <ActionForm
                                        url={`/residence-process/refunds/${refund.id}/complete`}
                                        label="Catat pengembalian dana tunai"
                                        confirmTitle="Konfirmasi Refund Tunai?"
                                        confirmMessage="Dana kelebihan bayar akan ditandai telah dikembalikan secara tunai kepada penghuni."
                                    >
                                        <Field
                                            name="recipient_name"
                                            label="Nama penerima refund"
                                        />
                                        <Field
                                            name="notes"
                                            label="Catatan penyerahan tunai (opsional)"
                                        />
                                    </ActionForm>
                                )}
                            </div>
                        ))}
                    </div>
                </details>
            )}

            <AmendmentsModalsAndHistory
                r={r}
                rooms={rooms}
                manager={manager}
                canMove={canMove}
                moveOpen={moveOpen}
                onCloseMove={() => setMoveOpen(false)}
                canReviseContract={canReviseContract}
                contractOpen={contractOpen}
                onCloseContract={() => setContractOpen(false)}
            />

            {r.can_operate &&
                !r.completed_at &&
                !r.ended_at &&
                checkInBlockers.length === 0 && (
                    <div className="border-emerald-200 bg-emerald-50/40 dark:border-emerald-900/60 dark:bg-emerald-950/15 rounded-xl border p-4">
                        <h3 className="mb-2.5 text-sm font-semibold">
                            Check-in Fisik &amp; Serah Kunci
                        </h3>
                        <ActionForm
                            url={workflow.checkIn.url(r.id)}
                            label="Konfirmasi check-in dan serah kunci"
                            confirmTitle="Konfirmasi Check-in Penghuni?"
                            confirmMessage="Status penghuni akan menjadi aktif di asrama setelah check-in dan serah kunci dicatat."
                        >
                            <ConfirmCheckbox name="identity_checked">
                                Identitas penghuni telah diperiksa langsung.
                            </ConfirmCheckbox>
                            <ConfirmCheckbox name="original_documents_checked">
                                {r.rate_unit === 'day'
                                    ? 'Bukti pembayaran telah diperiksa dan sesuai.'
                                    : 'Berkas asli sesuai dokumen yang disahkan.'}
                            </ConfirmCheckbox>
                            <ConfirmCheckbox name="keys_handed">
                                Penghuni hadir dan kunci telah diserahkan.
                            </ConfirmCheckbox>
                        </ActionForm>
                    </div>
                )}

            {canReturnKeys && (
                <Modal
                    open={returnKeysOpen}
                    onClose={() => setReturnKeysOpen(false)}
                    title="Pengembalian Kunci & Pemeriksaan Kamar"
                    width="max-w-xl"
                >
                    <div className="space-y-3">
                        {!r.checkout_request ? (
                            <ActionForm
                                url={workflow.requestInspection.url(r.id)}
                                label="Ajukan pemeriksaan kamar ke GO"
                            />
                        ) : (
                            <div className="bg-base-200/50 flex flex-wrap items-center gap-2 rounded-lg p-2.5 text-sm">
                                <span>Status inspeksi GO:</span>
                                <StatusBadge
                                    status={goInspectionStatus ?? 'menunggu'}
                                    label={
                                        goInspectionStatus ??
                                        'Menunggu petugas inspeksi'
                                    }
                                />
                            </div>
                        )}

                        {blockedReturnByInspection && (
                            <InfoCallout tone="warning">
                                Pengembalian kunci baru dapat diselesaikan
                                setelah petugas GO menyelesaikan pemeriksaan
                                kamar.
                            </InfoCallout>
                        )}

                        <ActionForm
                            url={workflow.returnKeys.url(r.id)}
                            label="Catat kunci kembali"
                            disabled={blockedReturnByInspection}
                            confirmTitle="Konfirmasi Pengembalian Kunci?"
                            confirmMessage="Kamar akan dilepas dari hunian aktif penghuni dan tercatat sesuai kondisi yang dipilih."
                            onSuccess={() => setReturnKeysOpen(false)}
                            onCancel={() => setReturnKeysOpen(false)}
                        >
                            <ConfirmCheckbox name="keys_received">
                                Kunci sudah diterima petugas.
                            </ConfirmCheckbox>
                            <ConfirmCheckbox name="room_vacated">
                                Penghuni telah mengosongkan tempat tinggal dan
                                kondisi telah diperiksa.
                            </ConfirmCheckbox>

                            <Field name="condition" label="Kondisi kamar">
                                <select
                                    className={fieldInputClass}
                                    name="condition"
                                >
                                    <option value="ready">
                                        Siap digunakan
                                    </option>
                                    <option value="damaged">
                                        Rusak / perlu penanganan
                                    </option>
                                </select>
                            </Field>

                            <Field
                                name="notes"
                                label="Catatan pemeriksaan fisik"
                            />
                        </ActionForm>
                    </div>
                </Modal>
            )}

            {manager && r.is_kipk && !r.reserved_room && (
                <ActionForm
                    url={workflow.allocate.url(r.id)}
                    label="Periksa kembali antrean alokasi KIP-K"
                />
            )}

            {canDisburseKipk && (
                <Modal
                    open={disburseOpen}
                    onClose={() => setDisburseOpen(false)}
                    title="Catat Pencairan KIP-K"
                    width="max-w-lg"
                >
                    <ActionForm
                        url={workflow.disburse.url(r.id)}
                        label="Simpan pencairan"
                        confirmTitle="Catat Pencairan KIP-K?"
                        confirmMessage="Tanggal pencairan dan jatuh tempo tagihan KIP-K akan diperbarui secara permanen."
                        onSuccess={() => setDisburseOpen(false)}
                        onCancel={() => setDisburseOpen(false)}
                    >
                        <Field
                            name="disbursed_at"
                            label="Tanggal pencairan"
                            type="date"
                        />
                        <Field
                            name="due_at"
                            label="Jatuh tempo pembayaran"
                            type="date"
                        />
                        <Field
                            name="reference"
                            label="Referensi konfirmasi pencairan"
                        />
                    </ActionForm>
                </Modal>
            )}

            {manager &&
                !r.workflow_version &&
                r.completed_at &&
                !r.historical_confirmed_at && (
                    <ActionForm
                        url={workflow.historical.url(r.id)}
                        label="Konfirmasi histori penghuni"
                        confirmTitle="Konfirmasi Data Histori?"
                        confirmMessage="Bukti kedatangan historis akan ditandai terkonfirmasi pada akun penghuni ini."
                    >
                        <Field
                            name="evidence"
                            label="Bukti kedatangan atau serah kunci historis"
                            type="file"
                        />
                        <Field name="notes" label="Dasar konfirmasi" />
                    </ActionForm>
                )}

            {canChangeStatus && (
                <ChangeRegistrationStatusModal
                    registration={statusModalOpen ? r : null}
                    onClose={() => setStatusModalOpen(false)}
                />
            )}
        </WorkflowPanel>
    );
}
