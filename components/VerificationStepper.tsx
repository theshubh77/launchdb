"use client";

import React from "react";
import {
  Sparkle,
  X,
  Check,
  Gauge,
  MagnifyingGlass,
  PaperPlaneTilt,
  WarningCircle,
} from "@phosphor-icons/react";
import { getSubmissionIdentityKeys } from "../app/utils/url";

export type VerificationStepKey =
  | "checking_duplicates"
  | "checking_dr"
  | "generating_description"
  | "submitting_directory";

export type StepStatus = "pending" | "in_progress" | "completed" | "skipped" | "error";

export interface VerificationStepState {
  key: VerificationStepKey;
  status: StepStatus;
}

export interface RejectedLinkEntry {
  step: VerificationStepKey;
  errorCode?: string;
  message: string;
}

export function createVerificationSteps(
  finalStep: "generating_description" | "submitting_directory"
): VerificationStepState[] {
  return [
    { key: "checking_duplicates", status: "pending" },
    { key: "checking_dr", status: "pending" },
    { key: finalStep, status: "pending" },
  ];
}

export function createStepsForFailedStep(
  finalStep: "generating_description" | "submitting_directory",
  failedStep: VerificationStepKey
): VerificationStepState[] {
  const order: VerificationStepKey[] = ["checking_duplicates", "checking_dr", finalStep];
  const failedIndex = order.indexOf(failedStep);
  return order.map((key, index) => {
    if (failedIndex === -1) return { key, status: index === 0 ? "error" : "pending" };
    if (index < failedIndex) return { key, status: "completed" };
    if (index === failedIndex) return { key, status: "error" };
    return { key, status: "pending" };
  });
}

export function findRejectedEntry(
  rawUrl: string,
  rejectedLinks: Record<string, RejectedLinkEntry>,
  allowedErrorCodes?: Set<string>
): RejectedLinkEntry | null {
  const keys = getSubmissionIdentityKeys(rawUrl);
  if (!keys) return null;

  const candidates = [
    rejectedLinks[keys.duplicateKey],
    keys.domainKey ? rejectedLinks[keys.domainKey] : undefined,
    rejectedLinks[keys.exactUrlKey],
  ];

  for (const entry of candidates) {
    if (!entry) continue;
    if (allowedErrorCodes && (!entry.errorCode || !allowedErrorCodes.has(entry.errorCode))) {
      continue;
    }
    return entry;
  }

  return null;
}

export function getRejectionBlockKey(
  rawUrl: string,
  errorCode?: string
): string | null {
  const keys = getSubmissionIdentityKeys(rawUrl);
  if (!keys) return null;
  if (errorCode === "low_dr" && keys.domainKey) {
    return keys.domainKey;
  }
  if (errorCode === "site_unreachable" || errorCode === "invalid_public_url") {
    return keys.exactUrlKey;
  }
  return keys.duplicateKey;
}

function getActiveStepText(
  step: VerificationStepKey,
  overrides?: Partial<Record<VerificationStepKey, string>>
): string {
  if (overrides?.[step]) {
    return overrides[step] as string;
  }
  switch (step) {
    case "checking_duplicates":
      return "Checking duplicates...";
    case "checking_dr":
      return "Checking DR...";
    case "generating_description":
      return "Generating description...";
    case "submitting_directory":
      return "Creating submission...";
  }
}

function getStepAriaLabel(step: VerificationStepKey): string {
  switch (step) {
    case "checking_duplicates":
      return "Checking duplicates";
    case "checking_dr":
      return "Checking DR";
    case "generating_description":
      return "Generating description";
    case "submitting_directory":
      return "Creating submission";
  }
}

function getConnectorClass(leftStatus: StepStatus, rightStatus: StepStatus): string {
  if (leftStatus === "error" || rightStatus === "error") return "error";
  if (leftStatus === "completed" || leftStatus === "skipped") return "done";
  return "";
}

function renderStepIcon(step: VerificationStepState) {
  if (step.status === "completed" || step.status === "skipped") {
    return <Check size={16} weight="bold" />;
  }
  if (step.status === "error") {
    return <X size={16} weight="bold" />;
  }
  const activeClass = step.status === "in_progress" ? `ai-step-svg--${step.key}` : "";
  if (step.key === "checking_duplicates") {
    return <MagnifyingGlass size={16} weight="bold" className={activeClass} />;
  }
  if (step.key === "checking_dr") {
    return <Gauge size={16} weight="bold" className={activeClass} />;
  }
  if (step.key === "submitting_directory") {
    return <PaperPlaneTilt size={16} weight="fill" className={activeClass} />;
  }
  return <Sparkle size={16} weight="fill" className={activeClass} />;
}

interface VerificationStepperProps {
  steps: VerificationStepState[];
  showStepper: boolean;
  errorMessage: string | null;
  stepTextOverrides?: Partial<Record<VerificationStepKey, string>>;
}

export default function VerificationStepper({
  steps,
  showStepper,
  errorMessage,
  stepTextOverrides,
}: VerificationStepperProps) {
  const activeStep = steps.find((item) => item.status === "in_progress") ?? null;

  return (
    <>
      {showStepper && (
        <div className="ai-stepper" role="region" aria-label="Verification progress">
          <div className="ai-stepper-track" role="list">
            {steps.map((step, index) => (
              <React.Fragment key={step.key}>
                <div
                  role="listitem"
                  className={`ai-step-node ai-step-node--${step.status}`}
                  aria-label={getStepAriaLabel(step.key)}
                  aria-current={step.status === "in_progress" ? "step" : undefined}
                >
                  <div className="ai-step-icon">{renderStepIcon(step)}</div>
                </div>
                {index < steps.length - 1 && (
                  <div
                    aria-hidden="true"
                    className={`ai-step-connector ${getConnectorClass(
                      step.status,
                      steps[index + 1].status
                    )}`}
                  />
                )}
              </React.Fragment>
            ))}
          </div>
          {activeStep && (
            <p className="ai-stepper-active-text" aria-live="polite">
              {getActiveStepText(activeStep.key, stepTextOverrides)}
            </p>
          )}
        </div>
      )}

      {errorMessage && (
        <div className="status-banner error ai-status-banner" role="alert">
          <WarningCircle size={17} weight="fill" style={{ flexShrink: 0 }} />
          <span>{errorMessage}</span>
        </div>
      )}
    </>
  );
}
