import React, { useEffect } from 'react';
import { AlertTriangle, X } from 'lucide-react';

export type ModalSize = 'sm' | 'md' | 'lg' | 'xl';

const SIZE_CLASSES: Record<ModalSize, string> = {
  sm: 'max-w-[460px]',
  md: 'max-w-[680px]',
  lg: 'max-w-[880px]',
  xl: 'max-w-[1100px]',
};

interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  size?: ModalSize;
  closeOnBackdrop?: boolean;
  closeOnEscape?: boolean;
  zIndexClass?: string;
  children: React.ReactNode;
}

export function Modal({
  isOpen,
  onClose,
  size = 'md',
  closeOnBackdrop = true,
  closeOnEscape = true,
  zIndexClass = 'z-50',
  children,
}: ModalProps) {
  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && closeOnEscape) {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, closeOnEscape, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className={`fixed inset-0 ${zIndexClass} flex items-center justify-center bg-slate-950/55 p-2 sm:p-4 backdrop-blur-[1px]`}
      role="dialog"
      aria-modal="true"
      onClick={(e) => {
        if (e.target === e.currentTarget && closeOnBackdrop) {
          onClose();
        }
      }}
    >
      <div
        className={`flex w-full ${SIZE_CLASSES[size]} max-h-[90vh] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-2xl`}
        onClick={(e) => e.stopPropagation()}
      >
        {children}
      </div>
    </div>
  );
}

interface ModalHeaderProps {
  title: string;
  description?: string;
  icon?: React.ReactNode;
  onClose?: () => void;
}

export function ModalHeader({ title, description, icon, onClose }: ModalHeaderProps) {
  return (
    <div className="flex shrink-0 items-start justify-between gap-3 border-b border-slate-100 px-5 py-4 sm:px-6">
      <div className="flex min-w-0 items-start gap-3">
        {icon && (
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-vvk-50 text-vvk-700">
            {icon}
          </div>
        )}
        <div className="min-w-0">
          <h2 className="text-base font-bold text-slate-900 sm:text-lg">{title}</h2>
          {description && (
            <p className="mt-0.5 text-xs text-slate-500 sm:text-sm">{description}</p>
          )}
        </div>
      </div>
      {onClose && (
        <button
          type="button"
          onClick={onClose}
          aria-label="Close modal"
          className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 focus:outline-none focus:ring-2 focus:ring-vvk-500"
        >
          <X className="h-5 w-5" />
        </button>
      )}
    </div>
  );
}

interface ModalBodyProps {
  className?: string;
  children: React.ReactNode;
}

export function ModalBody({ className = '', children }: ModalBodyProps) {
  return (
    <div className={`flex-1 overflow-y-auto px-5 py-4 sm:px-6 sm:py-5 ${className}`}>
      {children}
    </div>
  );
}

interface ModalFooterProps {
  className?: string;
  children: React.ReactNode;
}

export function ModalFooter({ className = '', children }: ModalFooterProps) {
  return (
    <div
      className={`flex shrink-0 flex-col-reverse gap-2.5 border-t border-slate-100 bg-slate-50/70 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-end sm:px-6 ${className}`}
    >
      {children}
    </div>
  );
}

interface ConfirmDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  description: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: 'danger' | 'primary';
  isLoading?: boolean;
  error?: string | null;
}

export function ConfirmDialog({
  isOpen,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  variant = 'danger',
  isLoading = false,
  error,
}: ConfirmDialogProps) {
  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size="sm"
      zIndexClass="z-[60]"
      closeOnBackdrop={!isLoading}
      closeOnEscape={!isLoading}
    >
      <ModalHeader
        title={title}
        onClose={isLoading ? undefined : onClose}
        icon={
          variant === 'danger' ? (
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-rose-50 text-rose-600">
              <AlertTriangle className="h-5 w-5" />
            </div>
          ) : undefined
        }
      />
      <ModalBody>
        <div className="text-sm leading-relaxed text-slate-600">{description}</div>
        {error && (
          <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
            {error}
          </div>
        )}
      </ModalBody>
      <ModalFooter>
        <button
          type="button"
          onClick={onClose}
          disabled={isLoading}
          className="w-full rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 sm:w-auto"
        >
          {cancelLabel}
        </button>
        <button
          type="button"
          onClick={onConfirm}
          disabled={isLoading}
          className={`w-full rounded-xl px-4 py-2 text-sm font-semibold text-white shadow-sm transition-colors disabled:opacity-60 sm:w-auto ${
            variant === 'danger'
              ? 'bg-rose-600 hover:bg-rose-700 focus:ring-2 focus:ring-rose-500'
              : 'bg-vvk-700 hover:bg-vvk-800 focus:ring-2 focus:ring-vvk-500'
          }`}
        >
          {isLoading ? 'Processing...' : confirmLabel}
        </button>
      </ModalFooter>
    </Modal>
  );
}
