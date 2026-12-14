"use client";

import React, { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { Sparkle, X, Spinner } from "@phosphor-icons/react";
import { validateSubmissionUrl } from "../app/utils/url";
import { readNdjsonStream } from "../app/utils/ndjson";
import type { PlatformType } from "../app/utils/directory";
import VerificationStepper, {
  createVerificationSteps,
  createStepsForFailedStep,
  findRejectedEntry,
  getRejectionBlockKey,
  type VerificationStepKey,
  type VerificationStepState,
  type StepStatus,
  type RejectedLinkEntry,
} from "./VerificationStepper";

export type { RejectedLinkEntry };
export type AiStepKey = "checking_duplicates" | "checking_dr" | "generating_description";

interface TurnstileRenderOptions {
  sitekey: string;
  theme: "light" | "dark";
  callback: (token: string) => void;
  "expired-callback"?: () => void;
  "error-callback"?: () => void;
}

interface TurnstileApi {
  render: (container: HTMLElement, options: TurnstileRenderOptions) => string;
  reset: (widgetId: string) => void;
  remove: (widgetId: string) => void;
}

interface WindowWithTurnstile extends Window {
  turnstile?: TurnstileApi;
}

interface StreamStepEvent {
  type: "step";
  step: AiStepKey;
  status: StepStatus;
}

interface StreamErrorEvent {
  type: "error";
  step?: AiStepKey;
  errorCode?: string;
  message?: string;
}

interface StreamSuccessEvent {
  type: "success";
  name?: string;
  description: string;
  link: string;
  platform: PlatformType;
}

type StreamEvent = StreamStepEvent | StreamErrorEvent | StreamSuccessEvent;

export interface GenerateDescriptionModalProps {
  initialLink: string;
  hasDirectoryName?: boolean;
  linkPlaceholder: string;
  isPlaceholderFaded: boolean;
  theme: "light" | "dark";
  rejectedLinks: Record<string, RejectedLinkEntry>;
  onRecordRejection: (blockKey: string, entry: RejectedLinkEntry) => void;
  onClose: () => void;
  onApplyGenerated: (result: {
    name?: string;
    description: string;
    link: string;
    platform: PlatformType;
  }) => void;
}

const TURNSTILE_SITEKEY = "0x4AAAAAADfY5f5eyqmjXZrK";

export default function GenerateDescriptionModal({
  initialLink,
  hasDirectoryName = false,
  linkPlaceholder,
  isPlaceholderFaded,
  theme,
  rejectedLinks,
  onRecordRejection,
  onClose,
  onApplyGenerated,
}: GenerateDescriptionModalProps) {
  const initialRejectedMatch = useMemo(
    () => (initialLink.trim() ? findRejectedEntry(initialLink.trim(), rejectedLinks) : null),
    // Initialize banner state on mount from initialLink only
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  const [link, setLink] = useState<string>(initialLink);
  const [linkError, setLinkError] = useState<string | null>(() => {
    const trimmed = initialLink.trim();
    return trimmed ? validateSubmissionUrl(trimmed) : null;
  });
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [isTurnstileLoading, setIsTurnstileLoading] = useState<boolean>(true);
  const [turnstileError, setTurnstileError] = useState<string | null>(null);

  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [hasStarted, setHasStarted] = useState<boolean>(() => Boolean(initialRejectedMatch));
  const [steps, setSteps] = useState<VerificationStepState[]>(() =>
    initialRejectedMatch
      ? createStepsForFailedStep("generating_description", initialRejectedMatch.step)
      : createVerificationSteps("generating_description")
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(
    () => initialRejectedMatch?.message ?? null
  );

  const turnstileContainerRef = useRef<HTMLDivElement>(null);
  const widgetIdRef = useRef<string | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const applyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef<boolean>(true);

  const currentRejectedMatch = useMemo(() => {
    const trimmed = link.trim();
    if (!trimmed) return null;
    return findRejectedEntry(trimmed, rejectedLinks);
  }, [link, rejectedLinks]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      abortControllerRef.current?.abort();
      if (applyTimerRef.current) {
        clearTimeout(applyTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !isGenerating) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isGenerating, onClose]);

  useEffect(() => {
    if (typeof window === "undefined") return;

    let timeoutId: ReturnType<typeof setTimeout> | undefined;
    let pollIntervalId: ReturnType<typeof setInterval> | undefined;
    let observer: MutationObserver | undefined;

    const cleanupWidget = () => {
      const turnstile = (window as WindowWithTurnstile).turnstile;
      if (turnstile && widgetIdRef.current) {
        try {
          turnstile.remove(widgetIdRef.current);
        } catch {
          // Ignore removal race on unmount
        }
        widgetIdRef.current = null;
      }
    };

    const renderWidget = () => {
      const turnstile = (window as WindowWithTurnstile).turnstile;
      const container = turnstileContainerRef.current;
      if (!turnstile || !container) return;

      cleanupWidget();

      observer = new MutationObserver(() => {
        const iframe = container.querySelector("iframe");
        if (iframe) {
          iframe.onload = () => {
            if (!mountedRef.current) return;
            setIsTurnstileLoading(false);
            if (timeoutId) clearTimeout(timeoutId);
          };
          observer?.disconnect();
        }
      });
      observer.observe(container, { childList: true, subtree: true });

      timeoutId = setTimeout(() => {
        if (!mountedRef.current) return;
        setIsTurnstileLoading(false);
        observer?.disconnect();
      }, 5000);

      try {
        widgetIdRef.current = turnstile.render(container, {
          sitekey: TURNSTILE_SITEKEY,
          theme: theme === "dark" ? "dark" : "light",
          callback: (token: string) => {
            if (!mountedRef.current) return;
            setTurnstileToken(token);
            setTurnstileError(null);
            setIsTurnstileLoading(false);
            if (timeoutId) clearTimeout(timeoutId);
          },
          "expired-callback": () => {
            if (!mountedRef.current) return;
            setTurnstileToken(null);
          },
          "error-callback": () => {
            if (!mountedRef.current) return;
            setTurnstileToken(null);
            setTurnstileError("Security check failed to load. Please try again.");
            setIsTurnstileLoading(false);
            if (timeoutId) clearTimeout(timeoutId);
          },
        });
      } catch {
        setIsTurnstileLoading(false);
      }
    };

    if ((window as WindowWithTurnstile).turnstile) {
      renderWidget();
    } else {
      pollIntervalId = setInterval(() => {
        if ((window as WindowWithTurnstile).turnstile) {
          clearInterval(pollIntervalId);
          renderWidget();
        }
      }, 100);
    }

    return () => {
      if (pollIntervalId) clearInterval(pollIntervalId);
      if (timeoutId) clearTimeout(timeoutId);
      observer?.disconnect();
      cleanupWidget();
    };
  }, [theme]);

  const resetTurnstileWidget = useCallback(() => {
    setTurnstileToken(null);
    const turnstile = (window as WindowWithTurnstile).turnstile;
    if (turnstile && widgetIdRef.current) {
      try {
        turnstile.reset(widgetIdRef.current);
      } catch {
        // Ignore reset failures if widget was unmounted
      }
    }
  }, []);

  const updateStep = useCallback((stepKey: VerificationStepKey, status: StepStatus) => {
    setSteps((prev) =>
      prev.map((item) => (item.key === stepKey ? { ...item, status } : item))
    );
  }, []);

  const handleLinkChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    setLink(value);

    const trimmed = value.trim();
    if (!trimmed) {
      setLinkError(null);
      setErrorMessage(null);
      setHasStarted(false);
      setSteps(createVerificationSteps("generating_description"));
      return;
    }

    const urlErr = validateSubmissionUrl(trimmed);
    setLinkError(urlErr);

    const rejectedMatch = findRejectedEntry(trimmed, rejectedLinks);
    if (rejectedMatch) {
      setErrorMessage(rejectedMatch.message);
      setHasStarted(true);
      setSteps(createStepsForFailedStep("generating_description", rejectedMatch.step));
    } else {
      setErrorMessage(null);
      setHasStarted(false);
      setSteps(createVerificationSteps("generating_description"));
    }
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isGenerating || currentRejectedMatch) return;

    const trimmedLink = link.trim();
    const urlError = validateSubmissionUrl(trimmedLink);
    if (urlError) {
      setLinkError(urlError);
      return;
    }

    if (!turnstileToken) {
      setTurnstileError("Please complete the security check");
      return;
    }

    setLinkError(null);
    setTurnstileError(null);
    setErrorMessage(null);
    setSteps(createVerificationSteps("generating_description"));
    setHasStarted(true);
    setIsGenerating(true);

    const controller = new AbortController();
    abortControllerRef.current = controller;

    let completedPayload: StreamSuccessEvent | null = null;
    let receivedError = false;

    try {
      const response = await fetch("/api/generate-description", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          link: trimmedLink,
          turnstileToken,
          includeName: !hasDirectoryName,
        }),
      });

      if (!response.ok) {
        let errorPayload: { error?: string } = {};
        try {
          errorPayload = (await response.json()) as { error?: string };
        } catch {
          // Ignore non-JSON error responses
        }
        setErrorMessage(
          errorPayload.error ||
            "Something went wrong while generating the description. Please try again."
        );
        return;
      }

      const handleEvent = (event: StreamEvent) => {
        if (event.type === "step") {
          updateStep(event.step, event.status);
          return;
        }

        if (event.type === "error") {
          receivedError = true;
          const failedStep: AiStepKey = event.step ?? "generating_description";
          const displayError =
            event.message ||
            "Something went wrong while generating the description. Please try again.";
          updateStep(failedStep, "error");
          setErrorMessage(displayError);

          if (
            event.errorCode === "duplicate" ||
            event.errorCode === "low_dr" ||
            event.errorCode === "site_unreachable"
          ) {
            const blockKey = getRejectionBlockKey(trimmedLink, event.errorCode);
            if (blockKey) {
              onRecordRejection(blockKey, {
                step: failedStep,
                errorCode: event.errorCode,
                message: displayError,
              });
            }
          }
          return;
        }

        if (event.type === "success") {
          completedPayload = event;
          updateStep("generating_description", "completed");
        }
      };

      const streamed = await readNdjsonStream<StreamEvent>(response, handleEvent);
      if (!streamed) {
        setErrorMessage(
          "Something went wrong while generating the description. Please try again."
        );
        return;
      }

      if (completedPayload) {
        const finalResult = completedPayload as StreamSuccessEvent;
        applyTimerRef.current = setTimeout(() => {
          if (!mountedRef.current) return;
          onApplyGenerated({
            ...(finalResult.name ? { name: finalResult.name } : {}),
            description: finalResult.description,
            link: finalResult.link,
            platform: finalResult.platform,
          });
        }, 450);
        return;
      }

      if (!receivedError) {
        setSteps((prev) =>
          prev.map((item) =>
            item.status === "in_progress" ? { ...item, status: "error" } : item
          )
        );
        setErrorMessage(
          "Something went wrong while generating the description. Please try again."
        );
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return;
      }
      setSteps((prev) =>
        prev.map((item) =>
          item.status === "in_progress" ? { ...item, status: "error" } : item
        )
      );
      setErrorMessage(
        "Something went wrong while generating the description. Please try again."
      );
    } finally {
      if (mountedRef.current && !completedPayload) {
        setIsGenerating(false);
        resetTurnstileWidget();
      }
    }
  };

  return (
    <div className="modal-overlay ai-modal-overlay">
      <div
        className="modal-content ai-modal-content"
        role="dialog"
        aria-modal="true"
        aria-labelledby="aiModalTitle"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h2 id="aiModalTitle" className="modal-title">
            <Sparkle size={20} weight="fill" />
            <span>Generate with AI</span>
          </h2>
          <button
            type="button"
            className="modal-close-btn"
            onClick={onClose}
            aria-label="Close"
            title="Close"
            disabled={isGenerating}
          >
            <X size={20} />
          </button>
        </div>

        <form onSubmit={handleGenerate} className="modal-form form-fade-in" noValidate>
          <p className="modal-description">
            {hasDirectoryName
              ? "Enter your directory submission link to automatically generate a concise description with AI."
              : "Enter your directory submission link to automatically generate a directory name and concise description with AI."}
          </p>

          <div className="form-group">
            <label htmlFor="aiDirLink" className="form-label">
              Submission Link
            </label>
            <input
              id="aiDirLink"
              type="url"
              placeholder={linkPlaceholder}
              value={link}
              onChange={handleLinkChange}
              className={`form-input ${linkError ? "input-error" : ""} ${
                isPlaceholderFaded ? "placeholder-fade" : ""
              }`}
              disabled={isGenerating}
              required
            />
            {linkError && <span className="error-message">{linkError}</span>}
          </div>

          <VerificationStepper
            steps={steps}
            showStepper={hasStarted}
            errorMessage={errorMessage}
            stepTextOverrides={
              hasDirectoryName
                ? undefined
                : { generating_description: "Generating name & description..." }
            }
          />

          <div className="turnstile-wrapper">
            {isTurnstileLoading && (
              <div className="turnstile-loading">
                <Spinner size={16} className="animate-spin" />
                <span>Loading security check...</span>
              </div>
            )}
            <div
              ref={turnstileContainerRef}
              style={{
                visibility: isTurnstileLoading ? "hidden" : "visible",
                position: isTurnstileLoading ? "absolute" : "static",
              }}
            />
          </div>
          {turnstileError && (
            <span className="error-message turnstile-error">{turnstileError}</span>
          )}

          <button
            type="submit"
            className="modal-submit-btn"
            disabled={isGenerating || !turnstileToken || Boolean(currentRejectedMatch)}
          >
            {isGenerating ? (
              <>
                <Spinner size={16} className="animate-spin" />
                <span>Generating...</span>
              </>
            ) : (
              <>
                <Sparkle size={16} weight="fill" />
                <span>Generate with AI</span>
              </>
            )}
          </button>
        </form>
      </div>
    </div>
  );
}
