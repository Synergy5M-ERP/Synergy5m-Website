import React, { useState, useRef, useEffect, useMemo } from "react";
import { ChevronDown, X } from "lucide-react";

export const TRADE_COUNTRY_OPTIONS = [
  { name: "India", tag: "Home / Domestic", aliases: ["in", "bharat"] },
  { name: "UAE", tag: "UAE CEPA", aliases: ["united arab emirates", "dubai", "ae"] },
  { name: "Australia", tag: "Australia ECTA", aliases: ["au"] },
  { name: "United Kingdom", tag: "GOV.UK API / CETA", aliases: ["uk", "gb", "britain", "england"] },
  { name: "United States", tag: "USITC API", aliases: ["usa", "us", "america"] },
  { name: "Germany", tag: "EU TARIC", aliases: ["de", "eu", "european union"] },
  { name: "France", tag: "EU TARIC", aliases: ["fr", "eu", "european union"] },
  { name: "Italy", tag: "EU TARIC", aliases: ["it", "eu", "european union"] },
  { name: "Netherlands", tag: "EU TARIC", aliases: ["nl", "holland", "eu", "european union"] },
  { name: "Spain", tag: "EU TARIC", aliases: ["es", "eu", "european union"] },
  { name: "Poland", tag: "EU TARIC", aliases: ["pl", "eu", "european union"] },
  { name: "Belgium", tag: "EU TARIC", aliases: ["be", "eu", "european union"] },
  { name: "Austria", tag: "EU TARIC", aliases: ["at", "eu", "european union"] },
  { name: "Sweden", tag: "EU TARIC", aliases: ["se", "eu", "european union"] },
  { name: "Denmark", tag: "EU TARIC", aliases: ["dk", "eu", "european union"] },
  { name: "Finland", tag: "EU TARIC", aliases: ["fi", "eu", "european union"] },
  { name: "Ireland", tag: "EU TARIC", aliases: ["ie", "eu", "european union"] },
  { name: "Portugal", tag: "EU TARIC", aliases: ["pt", "eu", "european union"] },
  { name: "Czech Republic", tag: "EU TARIC", aliases: ["cz", "czechia", "eu"] },
  { name: "Romania", tag: "EU TARIC", aliases: ["ro", "eu"] },
  { name: "Greece", tag: "EU TARIC", aliases: ["gr", "eu"] },
  { name: "Hungary", tag: "EU TARIC", aliases: ["hu", "eu"] },
  { name: "Slovakia", tag: "EU TARIC", aliases: ["sk", "eu"] },
  { name: "Bulgaria", tag: "EU TARIC", aliases: ["bg", "eu"] },
  { name: "Croatia", tag: "EU TARIC", aliases: ["hr", "eu"] },
  { name: "Lithuania", tag: "EU TARIC", aliases: ["lt", "eu"] },
  { name: "Slovenia", tag: "EU TARIC", aliases: ["si", "eu"] },
  { name: "Latvia", tag: "EU TARIC", aliases: ["lv", "eu"] },
  { name: "Estonia", tag: "EU TARIC", aliases: ["ee", "eu"] },
  { name: "Luxembourg", tag: "EU TARIC", aliases: ["lu", "eu"] },
  { name: "Cyprus", tag: "EU TARIC", aliases: ["cy", "eu"] },
  { name: "Malta", tag: "EU TARIC", aliases: ["mt", "eu"] },
  { name: "European Union", tag: "EU TARIC", aliases: ["eu", "eec"] },
  { name: "Singapore", tag: "CECA / ASEAN", aliases: ["sg", "asean"] },
  { name: "Malaysia", tag: "ASEAN FTA", aliases: ["my", "asean"] },
  { name: "Thailand", tag: "ASEAN FTA", aliases: ["th", "asean"] },
  { name: "Indonesia", tag: "ASEAN FTA", aliases: ["id", "asean"] },
  { name: "Vietnam", tag: "ASEAN FTA", aliases: ["vn", "asean"] },
  { name: "Philippines", tag: "ASEAN FTA", aliases: ["ph", "asean"] },
  { name: "Brunei", tag: "ASEAN FTA", aliases: ["bn", "asean"] },
  { name: "Cambodia", tag: "ASEAN FTA", aliases: ["kh", "asean"] },
  { name: "Laos", tag: "ASEAN FTA", aliases: ["la", "asean"] },
  { name: "Myanmar", tag: "ASEAN FTA", aliases: ["mm", "asean"] },
  { name: "Japan", tag: "Japan CEPA", aliases: ["jp"] },
  { name: "South Korea", tag: "Korea CEPA", aliases: ["kr", "korea", "republic of korea"] },
  { name: "Mauritius", tag: "Mauritius CECPA", aliases: ["mu"] },
  { name: "Oman", tag: "Oman CEPA", aliases: ["om"] },
  { name: "Switzerland", tag: "EFTA TEPA", aliases: ["ch", "efta"] },
  { name: "Norway", tag: "EFTA TEPA", aliases: ["no", "efta"] },
  { name: "Iceland", tag: "EFTA TEPA", aliases: ["is", "efta"] },
  { name: "Liechtenstein", tag: "EFTA TEPA", aliases: ["li", "efta"] },
  { name: "Bangladesh", tag: "SAFTA", aliases: ["bd", "safta"] },
  { name: "Bhutan", tag: "SAFTA", aliases: ["bt", "safta"] },
  { name: "Maldives", tag: "SAFTA", aliases: ["mv", "safta"] },
  { name: "Nepal", tag: "SAFTA", aliases: ["np", "safta"] },
  { name: "Pakistan", tag: "SAFTA", aliases: ["pk", "safta"] },
  { name: "Sri Lanka", tag: "ISFTA / SAFTA", aliases: ["lk", "safta", "isfta"] },
  { name: "Afghanistan", tag: "SAFTA", aliases: ["af", "safta"] },
  { name: "Saudi Arabia", tag: "GCC", aliases: ["sa", "ksa", "gcc"] },
  { name: "Qatar", tag: "GCC", aliases: ["qa", "gcc"] },
  { name: "Kuwait", tag: "GCC", aliases: ["kw", "gcc"] },
  { name: "Bahrain", tag: "GCC", aliases: ["bh", "gcc"] },
  { name: "Canada", tag: "Global Market", aliases: ["ca"] },
  { name: "New Zealand", tag: "Global Market", aliases: ["nz"] },
  { name: "Israel", tag: "Global Market", aliases: ["il"] },
  { name: "South Africa", tag: "Global Market", aliases: ["za"] },
  { name: "Brazil", tag: "Global Market", aliases: ["br"] },
  { name: "Mexico", tag: "Global Market", aliases: ["mx"] },
  { name: "China", tag: "Global Market", aliases: ["cn"] },
  { name: "Taiwan", tag: "Global Market", aliases: ["tw"] },
  { name: "Turkey", tag: "Global Market", aliases: ["tr"] },
  { name: "Egypt", tag: "Global Market", aliases: ["eg"] },
  { name: "Kenya", tag: "Global Market", aliases: ["ke"] },
  { name: "Nigeria", tag: "Global Market", aliases: ["ng"] },
  { name: "Chile", tag: "Global Market", aliases: ["cl"] },
];

/**
 * Searchable Country Combobox supporting live filtering by country name, ISO2 shorthand,
 * or FTA group (e.g. "uae", "eu", "asean", "efta", "safta"), plus direct custom typing.
 */
export default function SearchableCountrySelect({
  id,
  value = "",
  onChange,
  placeholder = "Search or type country...",
  required = false,
  inputStyle = {},
}) {
  const [open, setOpen] = useState(false);
  const [highlightIdx, setHighlightIdx] = useState(0);
  const containerRef = useRef(null);

  useEffect(() => {
    const handleOutsideClick = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, []);

  const filteredOptions = useMemo(() => {
    const q = String(value || "").trim().toLowerCase();
    if (!q) return TRADE_COUNTRY_OPTIONS;
    const exactMatch = TRADE_COUNTRY_OPTIONS.some(
      (c) => c.name.toLowerCase() === q
    );
    // If user clicked the dropdown with an already-selected exact country, still show matching + all
    const matches = TRADE_COUNTRY_OPTIONS.filter((c) => {
      if (c.name.toLowerCase().includes(q)) return true;
      if (c.tag.toLowerCase().includes(q)) return true;
      return c.aliases.some((a) => a.includes(q));
    });
    if (exactMatch && matches.length <= 1) {
      return TRADE_COUNTRY_OPTIONS;
    }
    return matches;
  }, [value]);

  const handleSelect = (countryName) => {
    onChange(countryName);
    setOpen(false);
  };

  const handleKeyDown = (e) => {
    if (!open && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
      setOpen(true);
      return;
    }
    if (!open) return;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      setHighlightIdx((prev) =>
        filteredOptions.length > 0 ? (prev + 1) % filteredOptions.length : 0
      );
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlightIdx((prev) =>
        filteredOptions.length > 0
          ? (prev - 1 + filteredOptions.length) % filteredOptions.length
          : 0
      );
    } else if (e.key === "Enter" && filteredOptions[highlightIdx]) {
      e.preventDefault();
      handleSelect(filteredOptions[highlightIdx].name);
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  };

  return (
    <div ref={containerRef} style={{ position: "relative", width: "100%" }}>
      <div style={{ position: "relative", display: "flex", alignItems: "center" }}>
        <input
          id={id}
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-autocomplete="list"
          aria-controls={`${id}-listbox`}
          required={required}
          value={value}
          onFocus={() => {
            setOpen(true);
            setHighlightIdx(0);
          }}
          onChange={(e) => {
            onChange(e.target.value);
            setOpen(true);
            setHighlightIdx(0);
          }}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          autoComplete="off"
          style={{
            ...inputStyle,
            paddingRight: value ? "46px" : "28px",
          }}
        />
        {value && (
          <button
            type="button"
            aria-label={`Clear ${id}`}
            onClick={() => {
              onChange("");
              setOpen(true);
            }}
            style={{
              position: "absolute",
              right: "24px",
              background: "transparent",
              border: "none",
              color: "#64748b",
              cursor: "pointer",
              padding: "2px",
              display: "inline-flex",
              alignItems: "center",
            }}
          >
            <X size={13} />
          </button>
        )}
        <button
          type="button"
          aria-label={`Toggle ${id} dropdown`}
          onClick={() => setOpen((prev) => !prev)}
          style={{
            position: "absolute",
            right: "6px",
            background: "transparent",
            border: "none",
            color: "#475569",
            cursor: "pointer",
            padding: "2px",
            display: "inline-flex",
            alignItems: "center",
          }}
        >
          <ChevronDown size={15} />
        </button>
      </div>

      {open && (
        <ul
          id={`${id}-listbox`}
          role="listbox"
          style={{
            position: "absolute",
            top: "calc(100% + 4px)",
            left: 0,
            right: 0,
            margin: 0,
            padding: "4px",
            listStyle: "none",
            background: "#ffffff",
            border: "1px solid #cbd5e1",
            borderRadius: "8px",
            boxShadow: "0 10px 24px rgba(15, 23, 42, 0.14)",
            maxHeight: "230px",
            overflowY: "auto",
            zIndex: 80,
          }}
        >
          {filteredOptions.length === 0 ? (
            <li style={{ padding: "8px 10px", fontSize: "12px", color: "#64748b" }}>
              No preset match — press Save to use &quot;{value}&quot;
            </li>
          ) : (
            filteredOptions.map((opt, idx) => {
              const isSelected =
                String(value || "").trim().toLowerCase() === opt.name.toLowerCase();
              const isHighlighted = idx === highlightIdx;
              return (
                <li
                  key={opt.name}
                  role="option"
                  aria-selected={isSelected}
                  onMouseEnter={() => setHighlightIdx(idx)}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    handleSelect(opt.name);
                  }}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: "8px",
                    padding: "7px 9px",
                    borderRadius: "6px",
                    fontSize: "12.5px",
                    cursor: "pointer",
                    background: isSelected
                      ? "#eff6ff"
                      : isHighlighted
                        ? "#f8fafc"
                        : "transparent",
                    color: "#0f172a",
                    fontWeight: isSelected ? 700 : 500,
                  }}
                >
                  <span>{opt.name}</span>
                  <span
                    style={{
                      fontSize: "10.5px",
                      fontWeight: 700,
                      color: "#0e7c86",
                      background: "#f0fdfa",
                      border: "1px solid #ccfbf1",
                      padding: "1px 6px",
                      borderRadius: "999px",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {opt.tag}
                  </span>
                </li>
              );
            })
          )}
        </ul>
      )}
    </div>
  );
}
