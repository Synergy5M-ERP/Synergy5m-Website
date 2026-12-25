import React, { useState, useRef, useEffect } from "react";
import { ChevronDown, Search, X } from "lucide-react";

/**
 * Searchable HS Code / Product Name combobox backed by /api/admin/global-trade-connect/search-hs.
 * Typing a partial name (e.g. "ma", "ink", "poly") OR digits (e.g. "3904") shows matching
 * WCO HS 6-digit codes alongside their full official descriptions.
 */
export default function SearchableHsCodeSelect({
  id,
  value = "",
  onChange,
  onSelectItem,
  placeholder = "Type HS code or name (e.g. ma, ink, 390410)...",
  required = false,
  inputStyle = {},
  ariaLabel,
}) {
  const [open, setOpen] = useState(false);
  const [options, setOptions] = useState([]);
  const [loading, setLoading] = useState(false);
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

  useEffect(() => {
    if (!open) return undefined;
    const q = String(value || "").trim();
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const token = localStorage.getItem("admin_token");
        const res = await fetch(
          `/api/admin/global-trade-connect/search-hs?q=${encodeURIComponent(q)}&limit=25`,
          {
            credentials: "include",
            headers: {
              Authorization: token ? `Bearer ${token}` : "",
            },
          }
        );
        if (res.ok) {
          const json = await res.json();
          if (json.success && Array.isArray(json.results)) {
            setOptions(json.results);
            setHighlightIdx(0);
          }
        }
      } catch {
        // Keep manual entry usable even if autocomplete fails
      } finally {
        setLoading(false);
      }
    }, 180);
    return () => clearTimeout(timer);
  }, [open, value]);

  const handleSelect = (item) => {
    onChange(item.hsCode);
    if (onSelectItem) onSelectItem(item);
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
        options.length > 0 ? (prev + 1) % options.length : 0
      );
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlightIdx((prev) =>
        options.length > 0
          ? (prev - 1 + options.length) % options.length
          : 0
      );
    } else if (e.key === "Enter" && options[highlightIdx]) {
      e.preventDefault();
      handleSelect(options[highlightIdx]);
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  };

  return (
    <div ref={containerRef} style={{ position: "relative", width: "100%" }}>
      <div style={{ position: "relative", display: "flex", alignItems: "center" }}>
        <Search
          size={13}
          color="#64748b"
          style={{ position: "absolute", left: "9px", pointerEvents: "none" }}
        />
        <input
          id={id}
          type="text"
          role="combobox"
          aria-label={ariaLabel}
          aria-expanded={open}
          aria-autocomplete="list"
          aria-controls={`${id}-listbox`}
          required={required}
          value={value}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            onChange(e.target.value);
            setOpen(true);
          }}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          autoComplete="off"
          style={{
            ...inputStyle,
            paddingLeft: "28px",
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
            minWidth: "280px",
            margin: 0,
            padding: "4px",
            listStyle: "none",
            background: "#ffffff",
            border: "1px solid #cbd5e1",
            borderRadius: "8px",
            boxShadow: "0 10px 24px rgba(15, 23, 42, 0.16)",
            maxHeight: "260px",
            overflowY: "auto",
            zIndex: 85,
          }}
        >
          {loading ? (
            <li style={{ padding: "8px 10px", fontSize: "12px", color: "#64748b" }}>
              Searching 5,613 WCO HS codes...
            </li>
          ) : options.length === 0 ? (
            <li style={{ padding: "8px 10px", fontSize: "12px", color: "#64748b" }}>
              No matching WCO HS item found for &quot;{value}&quot;
            </li>
          ) : (
            options.map((item, idx) => {
              const isHighlighted = idx === highlightIdx;
              return (
                <li
                  key={item.hsCode}
                  role="option"
                  aria-selected={String(value).trim() === item.hsCode}
                  onMouseEnter={() => setHighlightIdx(idx)}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    handleSelect(item);
                  }}
                  style={{
                    display: "flex",
                    alignItems: "flex-start",
                    gap: "8px",
                    padding: "7px 9px",
                    borderRadius: "6px",
                    fontSize: "12px",
                    cursor: "pointer",
                    background: isHighlighted ? "#eff6ff" : "transparent",
                    borderBottom: "1px solid #f8fafc",
                  }}
                >
                  <span
                    style={{
                      fontFamily: "monospace",
                      fontWeight: 800,
                      color: "#062f63",
                      background: "#e0f2fe",
                      padding: "2px 6px",
                      borderRadius: "5px",
                      flexShrink: 0,
                    }}
                  >
                    {item.hsCode}
                  </span>
                  <span style={{ color: "#1e293b", lineHeight: 1.35 }}>
                    {item.description}
                    {item.chapter && (
                      <span style={{ color: "#64748b", fontSize: "11px" }}>
                        {" "}
                        (Ch.{item.chapter})
                      </span>
                    )}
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
