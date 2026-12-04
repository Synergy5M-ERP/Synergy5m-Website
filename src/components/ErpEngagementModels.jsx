import React, { useState } from "react";
import { ArrowRight, Check, Layers, RotateCw, SlidersHorizontal, Users } from "lucide-react";

/**
 * SYN ERP 10 commercial & engagement models with concise, scannable copy.
 */
export const ERP_ENGAGEMENT_MODELS = [
  {
    id: "option-1",
    optionLabel: "OPTION 1",
    tagLine: "Maximum flexibility",
    modelTitle: "One-Time Development & Ownership",
    customisationLevel: "Extensive / High Customisation",
    bestSuitedFor: "Best for highly customised ERP needs.",
    tone: "light",
    position: "left",
    icon: SlidersHorizontal,
    features: [
      { included: true, text: "One-time development & implementation" },
      { included: true, text: "Extensive workflow & process customisation" },
      { included: true, text: "Custom feature additions on agreement" },
      { included: true, text: "Customer-specific ERP solution" },
    ],
    backDetails: {
      scopeNote: "Tailored ERP built around your specific workflows.",
      proposalTerms: [
        "Software ownership defined per proposal",
        "Hosting, support & upgrades scoped",
        "Data ownership & exit terms documented",
      ],
    },
  },
  {
    id: "option-2",
    optionLabel: "OPTION 2",
    tagLine: "Balanced + AMC",
    modelTitle: "Partial Investment + AMC",
    customisationLevel: "Moderate / Selective Customisation",
    bestSuitedFor: "Best for balanced investment & flexibility.",
    tone: "orange",
    position: "center",
    featured: true,
    icon: Layers,
    features: [
      { included: true, text: "Partial upfront development charges" },
      { included: true, text: "Selective business customisation" },
      { included: true, text: "Ongoing AMC support & updates" },
      { included: false, text: "Extra customisation on mutual terms" },
    ],
    backDetails: {
      scopeNote: "Shared development investment with structured AMC.",
      proposalTerms: [
        "Software & IP terms defined per proposal",
        "Technical support, maintenance & updates",
        "Hosting, data & exit terms scoped cleanly",
      ],
    },
  },
  {
    id: "option-3",
    optionLabel: "OPTION 3",
    tagLine: "Monthly Subscription",
    modelTitle: "User-Based Monthly Subscription",
    customisationLevel: "Branding & Profile Only",
    bestSuitedFor: "Best for standard ERP with low upfront cost.",
    tone: "light",
    position: "right",
    icon: Users,
    features: [
      { included: true, text: "Monthly per-user pricing" },
      { included: true, text: "Standard predefined ERP modules" },
      {
        included: true,
        text: "Branding & statutory profile only:",
        subItems: [
          "Company Name",
          "Registered Address",
          "GST / Tax Details",
          "Company Logo",
        ],
      },
      { included: false, text: "No functional / workflow customisation" },
    ],
    backDetails: {
      scopeNote: "Predictable SaaS pricing on standard modules.",
      proposalTerms: [
        "Managed hosting & standard support",
        "Company Name, Address, GST & Logo setup",
        "Data ownership & exit terms in proposal",
      ],
    },
  },
];

/**
 * Renders the SYN ERP 10 costing header and orange-and-white 3D flip engagement cards.
 */
export default function ErpEngagementModels({ onSelectPlan }) {
  const [flippedId, setFlippedId] = useState(null);

  const toggleFlip = (id) => {
    setFlippedId((prev) => (prev === id ? null : id));
  };

  const handleChooseClick = (event, model) => {
    event.stopPropagation();
    if (onSelectPlan) {
      onSelectPlan(model);
    }
  };

  return (
    <section
      id="subscription-plan"
      className="erp-models-showcase"
      aria-label="SYN ERP 10 – Flexible Commercial & Engagement Models"
    >
      <header className="erp-models-head">
        <span className="erp-head-kicker">SYN ERP 10 • Subscription &amp; Costing Plans</span>
        <h4>Flexible Commercial &amp; Costing Models</h4>


      </header>

      <div className="erp-models-grid">
        {ERP_ENGAGEMENT_MODELS.map((model) => {
          const isFlipped = flippedId === model.id;
          return (
            <div
              key={model.id}
              className={`erp-tier-wrap tone-${model.tone} pos-${model.position}${model.featured ? " is-featured" : ""
                }${isFlipped ? " is-flipped" : ""}`}
            >
              <div
                className="erp-flip-card"
                role="button"
                tabIndex={0}
                aria-pressed={isFlipped}
                aria-label={`${model.modelTitle} — flip for key terms`}
                onClick={() => toggleFlip(model.id)}
                onKeyDown={(event) => {
                  if (event.target.closest("button")) return;
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    toggleFlip(model.id);
                  }
                }}
              >
                <div className="erp-flip-inner">
                  {/* FRONT FACE */}
                  <article className="erp-model-card erp-flip-face erp-flip-front">
                    <header className="erp-tier-header">
                      <div className="erp-tier-meta">
                        <span className="erp-tier-tag">{model.tagLine}</span>
                        <span className="erp-flip-hint" aria-hidden="true">
                          <RotateCw size={11} />
                        </span>
                      </div>
                      <h5 className="erp-tier-title">{model.modelTitle}</h5>
                    </header>

                    <div className="erp-custom-highlight">
                      <span className="erp-custom-kicker">Customisation Level</span>
                      <strong>{model.customisationLevel}</strong>
                    </div>

                    <ul className="erp-model-points">
                      {model.features.map((feature) => (
                        <li
                          key={feature.text}
                          className={feature.included ? "is-included" : "is-secondary"}
                        >
                          <Check size={13} className="erp-check-icon" aria-hidden="true" />
                          <div className="erp-point-body">
                            <span>{feature.text}</span>
                            {feature.subItems && (
                              <ul className="erp-subitems">
                                {feature.subItems.map((sub) => (
                                  <li key={sub}>{sub}</li>
                                ))}
                              </ul>
                            )}
                          </div>
                        </li>
                      ))}
                    </ul>

                    <p className="erp-ribbon-fit">{model.bestSuitedFor}</p>

                    <div className="erp-card-cta">
                      <button
                        type="button"
                        className="erp-choose-plan-btn"
                        aria-label={`Choose Plan: ${model.modelTitle}`}
                        onClick={(event) => handleChooseClick(event, model)}
                      >
                        Choose Plan <ArrowRight size={13} aria-hidden="true" />
                      </button>
                    </div>
                  </article>

                  {/* BACK FACE */}
                  <article className="erp-model-card erp-flip-face erp-flip-back">
                    <header className="erp-tier-header">
                      <div className="erp-tier-meta">
                        <span className="erp-tier-tag">Proposal Terms</span>
                        <span className="erp-flip-hint" aria-hidden="true">
                          <RotateCw size={11} />
                        </span>
                      </div>
                      <h5 className="erp-tier-title">{model.modelTitle}</h5>
                    </header>

                    <div className="erp-back-suited">
                      <span className="erp-custom-kicker">Ideal Fit</span>
                      <strong>{model.bestSuitedFor}</strong>
                    </div>

                    <p className="erp-back-scope">{model.backDetails.scopeNote}</p>

                    <ul className="erp-model-points">
                      {model.backDetails.proposalTerms.map((term) => (
                        <li key={term} className="is-included">
                          <Check size={13} className="erp-check-icon" aria-hidden="true" />
                          <span className="erp-point-body">{term}</span>
                        </li>
                      ))}
                    </ul>

                    <div className="erp-card-cta">
                      <button
                        type="button"
                        className="erp-choose-plan-btn"
                        aria-label={`Get Details: ${model.modelTitle}`}
                        onClick={(event) => handleChooseClick(event, model)}
                      >
                        Choose Plan <ArrowRight size={13} aria-hidden="true" />
                      </button>
                    </div>
                  </article>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
