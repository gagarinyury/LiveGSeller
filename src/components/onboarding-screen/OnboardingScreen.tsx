import { FormEvent, useEffect, useMemo, useState } from "react";
import { BACKEND_URL } from "../../lib/app-config";
import "./onboarding-screen.scss";

type ShippingMode = "free" | "flat" | "calculated";

const MARKETPLACES = [
  { value: "EBAY_US", label: "eBay US" },
  { value: "EBAY_GB", label: "eBay UK" },
  { value: "EBAY_FR", label: "eBay France" },
  { value: "EBAY_DE", label: "eBay Germany" },
  { value: "EBAY_IT", label: "eBay Italy" },
  { value: "EBAY_ES", label: "eBay Spain" },
  { value: "EBAY_CA", label: "eBay Canada" },
  { value: "EBAY_AU", label: "eBay Australia" },
];

const COUNTRY_OPTIONS = [
  { value: "FR", label: "France" },
  { value: "US", label: "United States" },
  { value: "GB", label: "United Kingdom" },
  { value: "DE", label: "Germany" },
  { value: "IT", label: "Italy" },
  { value: "ES", label: "Spain" },
  { value: "BE", label: "Belgium" },
  { value: "NL", label: "Netherlands" },
  { value: "CH", label: "Switzerland" },
  { value: "CA", label: "Canada" },
  { value: "AU", label: "Australia" },
];

export type OnboardingDefaults = {
  marketplaceId: string;
  merchantLocation: {
    locationKey?: string;
    name: string;
    addressLine1: string;
    city: string;
    stateOrProvince: string;
    postalCode: string;
    countryCode: string;
  };
  handlingTimeDays: number;
  domesticShipping: {
    mode: ShippingMode;
    serviceCode?: string;
    flatCost?: number;
  };
  internationalShipping: {
    enabled: boolean;
    mode?: ShippingMode;
    serviceCode?: string;
    flatCost?: number;
  };
  returns: {
    accepted: boolean;
    returnWindowDays?: number;
    returnShippingPayer?: "buyer";
  };
  payment: {
    immediatePayRequired: boolean;
  };
};

type OnboardingReadiness = {
  hasMerchantLocation?: boolean;
  hasPaymentPolicy?: boolean;
  hasReturnPolicy?: boolean;
  hasFulfillmentPolicy?: boolean;
  warnings?: string[];
};

type OnboardingScreenProps = {
  authError?: string | null;
  initialDefaults: OnboardingDefaults | null;
  initialReadiness?: OnboardingReadiness | null;
  disconnecting?: boolean;
  onDisconnect: () => Promise<void> | void;
  onSaved: () => Promise<void> | void;
};

type SaveResponse = {
  ok?: boolean;
  message?: string;
  defaults?: OnboardingDefaults;
  ebayReadiness?: OnboardingReadiness;
  details?: {
    fieldErrors?: Record<string, string[] | undefined>;
    formErrors?: string[];
  };
};

function toCurrencyInput(value?: number) {
  return value === undefined ? "" : String(value);
}

function normalizeDefaults(defaults: OnboardingDefaults | null): OnboardingDefaults {
  if (defaults) {
    return {
      ...defaults,
      merchantLocation: {
        ...defaults.merchantLocation,
        locationKey: defaults.merchantLocation.locationKey || "",
      },
      domesticShipping: {
        ...defaults.domesticShipping,
        serviceCode: defaults.domesticShipping.serviceCode || "",
      },
      internationalShipping: {
        ...defaults.internationalShipping,
        serviceCode: defaults.internationalShipping.serviceCode || "",
      },
      returns: {
        accepted: defaults.returns.accepted,
        returnWindowDays: defaults.returns.returnWindowDays || 30,
        returnShippingPayer: "buyer",
      },
    };
  }

  return {
    marketplaceId: "EBAY_US",
    merchantLocation: {
      locationKey: "",
      name: "",
      addressLine1: "",
      city: "",
      stateOrProvince: "",
      postalCode: "",
      countryCode: "FR",
    },
    handlingTimeDays: 3,
    domesticShipping: {
      mode: "free",
      serviceCode: "",
    },
    internationalShipping: {
      enabled: false,
      serviceCode: "",
    },
    returns: {
      accepted: true,
      returnWindowDays: 30,
      returnShippingPayer: "buyer",
    },
    payment: {
      immediatePayRequired: true,
    },
  };
}

export default function OnboardingScreen({
  authError,
  initialDefaults,
  initialReadiness,
  disconnecting = false,
  onDisconnect,
  onSaved,
}: OnboardingScreenProps) {
  const [formValues, setFormValues] = useState<OnboardingDefaults>(
    normalizeDefaults(initialDefaults)
  );
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [readiness, setReadiness] = useState<OnboardingReadiness | null>(
    initialReadiness || null
  );
  const [showAdvancedShipping, setShowAdvancedShipping] = useState(false);
  const [showManualReturnWindow, setShowManualReturnWindow] = useState(false);

  useEffect(() => {
    const nextDefaults = normalizeDefaults(initialDefaults);
    setFormValues(nextDefaults);
    setShowManualReturnWindow(
      Boolean(nextDefaults.returns.returnWindowDays && ![14, 30].includes(nextDefaults.returns.returnWindowDays))
    );
  }, [initialDefaults]);

  useEffect(() => {
    setReadiness(initialReadiness || null);
  }, [initialReadiness]);

  const fieldErrorSummary = useMemo(() => {
    if (!submitError) {
      return null;
    }
    return submitError;
  }, [submitError]);

  function setMerchantLocationField(
    key: keyof OnboardingDefaults["merchantLocation"],
    value: string
  ) {
    setFormValues((current) => ({
      ...current,
      merchantLocation: {
        ...current.merchantLocation,
        [key]: value,
      },
    }));
  }

  function setDomesticShippingField(
    key: keyof OnboardingDefaults["domesticShipping"],
    value: string | number | undefined
  ) {
    setFormValues((current) => ({
      ...current,
      domesticShipping: {
        ...current.domesticShipping,
        [key]: value,
      },
    }));
  }

  function setInternationalShippingField(
    key: keyof OnboardingDefaults["internationalShipping"],
    value: string | number | boolean | undefined
  ) {
    setFormValues((current) => ({
      ...current,
      internationalShipping: {
        ...current.internationalShipping,
        [key]: value,
      },
    }));
  }

  function setReturnWindowDays(days: number) {
    setFormValues((current) => ({
      ...current,
      returns: {
        ...current.returns,
        returnWindowDays: days,
        returnShippingPayer: "buyer",
      },
    }));
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    async function save() {
      try {
        setSubmitting(true);
        setSubmitError(null);

        const payload: OnboardingDefaults = {
          ...formValues,
          merchantLocation: {
            ...formValues.merchantLocation,
            locationKey:
              formValues.merchantLocation.locationKey?.trim() || undefined,
          },
          domesticShipping: {
            ...formValues.domesticShipping,
            serviceCode: showAdvancedShipping
              ? formValues.domesticShipping.serviceCode?.trim() || undefined
              : undefined,
            flatCost:
              formValues.domesticShipping.mode === "flat"
                ? formValues.domesticShipping.flatCost
                : undefined,
          },
          internationalShipping: {
            ...formValues.internationalShipping,
            mode: formValues.internationalShipping.enabled
              ? formValues.internationalShipping.mode
              : undefined,
            serviceCode:
              formValues.internationalShipping.enabled && showAdvancedShipping
                ? formValues.internationalShipping.serviceCode?.trim() || undefined
                : undefined,
            flatCost:
              formValues.internationalShipping.enabled &&
              formValues.internationalShipping.mode === "flat"
                ? formValues.internationalShipping.flatCost
                : undefined,
          },
          returns: {
            accepted: formValues.returns.accepted,
            returnWindowDays: formValues.returns.accepted
              ? Math.min(30, Math.max(1, formValues.returns.returnWindowDays || 30))
              : undefined,
            returnShippingPayer: formValues.returns.accepted ? "buyer" : undefined,
          },
        };

        const response = await fetch(`${BACKEND_URL}/api/onboarding/defaults`, {
          method: "POST",
          credentials: "include",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify(payload),
        });
        const result = (await response.json()) as SaveResponse;

        if (!response.ok) {
          const detailSummary = result.details?.formErrors?.join(" ");
          throw new Error(
            detailSummary || result.message || "Failed to save onboarding defaults."
          );
        }

        setReadiness(result.ebayReadiness || null);
        await onSaved();
      } catch (error) {
        setSubmitError(error instanceof Error ? error.message : String(error));
      } finally {
        setSubmitting(false);
      }
    }

    void save();
  }

  return (
    <main className="onboarding-screen">
      <section className="onboarding-screen__hero">
        <div>
          <p className="onboarding-screen__eyebrow">Seller Onboarding</p>
          <h1>Set your default seller setup once and reuse it everywhere.</h1>
        </div>
        <p className="onboarding-screen__body">
          These are starter defaults for this app, not a locked eBay profile.
          You can still change policies directly in eBay, and if something
          important is missing later we will ask you to review onboarding again.
        </p>
        <div className="onboarding-screen__actions">
          <button
            className="onboarding-screen__secondary"
            type="button"
            onClick={() => void onDisconnect()}
            disabled={disconnecting || submitting}
          >
            {disconnecting ? "Disconnecting..." : "Disconnect eBay"}
          </button>
          <a className="onboarding-screen__link" href={`${BACKEND_URL}/privacy`}>
            Privacy
          </a>
        </div>
        {authError ? <p className="onboarding-screen__error">{authError}</p> : null}
      </section>

      <div className="onboarding-screen__grid">
        <form className="onboarding-form" onSubmit={handleSubmit}>
          <section className="onboarding-form__section">
            <h2>Marketplace</h2>
            <label>
              <span>Where do you want to sell by default?</span>
              <select
                value={formValues.marketplaceId}
                onChange={(event) =>
                  setFormValues((current) => ({
                    ...current,
                    marketplaceId: event.target.value,
                  }))
                }
              >
                {MARKETPLACES.map((marketplace) => (
                  <option key={marketplace.value} value={marketplace.value}>
                    {marketplace.label}
                  </option>
                ))}
              </select>
            </label>
          </section>

          <section className="onboarding-form__section">
            <h2>Ship-From Location</h2>
            <p className="onboarding-form__hint">
              Enter the real address you ship from. The app handles the internal
              eBay location key for you.
            </p>
            <label>
              <span>Location name</span>
              <input
                value={formValues.merchantLocation.name}
                onChange={(event) =>
                  setMerchantLocationField("name", event.target.value)
                }
              />
            </label>
            <label>
              <span>Address line 1</span>
              <input
                value={formValues.merchantLocation.addressLine1}
                onChange={(event) =>
                  setMerchantLocationField("addressLine1", event.target.value)
                }
              />
            </label>
            <div className="onboarding-form__row">
              <label>
                <span>City</span>
                <input
                  value={formValues.merchantLocation.city}
                  onChange={(event) =>
                    setMerchantLocationField("city", event.target.value)
                  }
                />
              </label>
              <label>
                <span>State / Province</span>
                <input
                  value={formValues.merchantLocation.stateOrProvince}
                  onChange={(event) =>
                    setMerchantLocationField("stateOrProvince", event.target.value)
                  }
                />
              </label>
            </div>
            <div className="onboarding-form__row">
              <label>
                <span>Postal code</span>
                <input
                  value={formValues.merchantLocation.postalCode}
                  onChange={(event) =>
                    setMerchantLocationField("postalCode", event.target.value)
                  }
                />
              </label>
              <label>
                <span>Ship-from country</span>
                <select
                  value={formValues.merchantLocation.countryCode}
                  onChange={(event) =>
                    setMerchantLocationField("countryCode", event.target.value)
                  }
                >
                  {COUNTRY_OPTIONS.map((country) => (
                    <option key={country.value} value={country.value}>
                      {country.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </section>

          <section className="onboarding-form__section">
            <h2>Shipping</h2>
            <label>
              <span>Handling time (days)</span>
              <input
                min={1}
                max={30}
                type="number"
                value={formValues.handlingTimeDays}
                onChange={(event) =>
                  setFormValues((current) => ({
                    ...current,
                    handlingTimeDays: Number(event.target.value) || 1,
                  }))
                }
              />
            </label>
            <label>
              <span>Shipping in your main market</span>
              <select
                value={formValues.domesticShipping.mode}
                onChange={(event) =>
                  setDomesticShippingField("mode", event.target.value as ShippingMode)
                }
              >
                <option value="free">Free shipping</option>
                <option value="flat">Flat rate</option>
                <option value="calculated">Calculated</option>
              </select>
            </label>
            {formValues.domesticShipping.mode === "flat" ? (
              <label>
                <span>Flat shipping cost</span>
                <input
                  min={0}
                  step="0.01"
                  type="number"
                  value={toCurrencyInput(formValues.domesticShipping.flatCost)}
                  onChange={(event) =>
                    setDomesticShippingField(
                      "flatCost",
                      event.target.value === "" ? undefined : Number(event.target.value)
                    )
                  }
                />
              </label>
            ) : null}
            <label className="onboarding-form__checkbox">
              <input
                checked={showAdvancedShipping}
                type="checkbox"
                onChange={(event) => setShowAdvancedShipping(event.target.checked)}
              />
              <span>Enter shipping service codes manually</span>
            </label>

            {showAdvancedShipping ? (
              <label>
                <span>Main market service code (advanced, optional)</span>
                <input
                  value={formValues.domesticShipping.serviceCode || ""}
                  onChange={(event) =>
                    setDomesticShippingField("serviceCode", event.target.value)
                  }
                />
              </label>
            ) : null}

            <label className="onboarding-form__checkbox">
              <input
                checked={formValues.internationalShipping.enabled}
                type="checkbox"
                onChange={(event) =>
                  setInternationalShippingField("enabled", event.target.checked)
                }
              />
              <span>Offer international shipping</span>
            </label>

            {formValues.internationalShipping.enabled ? (
              <>
                <label>
                  <span>International shipping mode</span>
                  <select
                    value={formValues.internationalShipping.mode || ""}
                    onChange={(event) =>
                      setInternationalShippingField(
                        "mode",
                        event.target.value as ShippingMode
                      )
                    }
                  >
                    <option value="">Select mode</option>
                    <option value="free">Free shipping</option>
                    <option value="flat">Flat rate</option>
                    <option value="calculated">Calculated</option>
                  </select>
                </label>
                {formValues.internationalShipping.mode === "flat" ? (
                  <label>
                    <span>International flat cost</span>
                    <input
                      min={0}
                      step="0.01"
                      type="number"
                      value={toCurrencyInput(formValues.internationalShipping.flatCost)}
                      onChange={(event) =>
                        setInternationalShippingField(
                          "flatCost",
                          event.target.value === "" ? undefined : Number(event.target.value)
                        )
                      }
                    />
                  </label>
                ) : null}
                {showAdvancedShipping ? (
                  <label>
                    <span>International service code (advanced, optional)</span>
                    <input
                      value={formValues.internationalShipping.serviceCode || ""}
                      onChange={(event) =>
                        setInternationalShippingField("serviceCode", event.target.value)
                      }
                    />
                  </label>
                ) : null}
              </>
            ) : null}
          </section>

          <section className="onboarding-form__section">
            <h2>Returns & Payment</h2>
            <p className="onboarding-form__hint">
              Return shipping is set to buyer-paid by default. You can still
              change this later in eBay.
            </p>
            <label className="onboarding-form__checkbox">
              <input
                checked={formValues.returns.accepted}
                type="checkbox"
                onChange={(event) =>
                  setFormValues((current) => ({
                    ...current,
                    returns: {
                      ...current.returns,
                      accepted: event.target.checked,
                    },
                  }))
                }
              />
              <span>Accept returns</span>
            </label>
            {formValues.returns.accepted ? (
              <>
                <div className="onboarding-form__pill-row">
                  {[14, 30].map((days) => (
                    <button
                      key={days}
                      className={
                        formValues.returns.returnWindowDays === days &&
                        !showManualReturnWindow
                          ? "onboarding-form__pill onboarding-form__pill--active"
                          : "onboarding-form__pill"
                      }
                      type="button"
                      onClick={() => {
                        setShowManualReturnWindow(false);
                        setReturnWindowDays(days);
                      }}
                    >
                      {days} days
                    </button>
                  ))}
                </div>
                <label className="onboarding-form__checkbox">
                  <input
                    checked={showManualReturnWindow}
                    type="checkbox"
                    onChange={(event) => setShowManualReturnWindow(event.target.checked)}
                  />
                  <span>Set return window manually</span>
                </label>
                {showManualReturnWindow ? (
                  <label>
                    <span>Return window (days, up to 30)</span>
                    <input
                      min={1}
                      max={30}
                      type="number"
                      value={formValues.returns.returnWindowDays || 30}
                      onChange={(event) =>
                        setReturnWindowDays(
                          Math.min(30, Math.max(1, Number(event.target.value) || 30))
                        )
                      }
                    />
                  </label>
                ) : null}
              </>
            ) : null}

            <label className="onboarding-form__checkbox">
              <input
                checked={formValues.payment.immediatePayRequired}
                type="checkbox"
                onChange={(event) =>
                  setFormValues((current) => ({
                    ...current,
                    payment: {
                      immediatePayRequired: event.target.checked,
                    },
                  }))
                }
              />
              <span>Require immediate payment</span>
            </label>
          </section>

          {fieldErrorSummary ? (
            <p className="onboarding-form__error">{fieldErrorSummary}</p>
          ) : null}

          <button
            className="onboarding-form__submit"
            type="submit"
            disabled={submitting || disconnecting}
          >
            {submitting ? "Saving..." : "Save seller defaults"}
          </button>
        </form>

        <aside className="onboarding-summary">
          <section className="onboarding-summary__card">
            <h2>What this setup unlocks</h2>
            <ul>
              <li>The live agent stops asking repetitive account-level questions.</li>
              <li>The app can reuse your defaults and resolve eBay setup in the backend.</li>
              <li>You can reconnect from another browser and reuse the same setup.</li>
              <li>If eBay setup becomes incomplete later, onboarding will appear again.</li>
            </ul>
          </section>

          <section className="onboarding-summary__card onboarding-summary__card--status">
            <h2>eBay readiness check</h2>
            <ul>
              <li>
                Merchant location: {readiness?.hasMerchantLocation ? "ready" : "missing"}
              </li>
              <li>
                Payment policy: {readiness?.hasPaymentPolicy ? "ready" : "missing"}
              </li>
              <li>
                Return policy: {readiness?.hasReturnPolicy ? "ready" : "missing"}
              </li>
              <li>
                Fulfillment policy: {readiness?.hasFulfillmentPolicy ? "ready" : "missing"}
              </li>
            </ul>
            {readiness?.warnings?.length ? (
              <div className="onboarding-summary__warnings">
                {readiness.warnings.map((warning) => (
                  <p key={warning}>{warning}</p>
                ))}
              </div>
            ) : (
              <p className="onboarding-summary__success">
                No readiness blockers were reported from eBay.
              </p>
            )}
          </section>
        </aside>
      </div>
    </main>
  );
}
