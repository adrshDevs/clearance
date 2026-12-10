import { ImageResponse } from "next/og";

export const alt = "Clearance, the release desk for Jira teams: it stamps each fix version Clear, Hold or No-go.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "72px 80px",
          background: "#0a0d14",
          color: "#e9edf3",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 16, fontSize: 40, letterSpacing: -1 }}>
            <svg width="44" height="44" viewBox="0 0 24 24">
              <path fill="#5ab9fc" d="M2.5 21.5V12a9.5 9.5 0 0 1 19 0v9.5h-6V12a3.5 3.5 0 0 0-7 0v9.5z" />
            </svg>
            Clearance
          </div>
          <div
            style={{
              display: "flex",
              fontSize: 36,
              fontWeight: 600,
              letterSpacing: 4,
              color: "#f07167",
              border: "4px solid #f07167",
              borderRadius: 6,
              padding: "8px 18px 6px",
              transform: "rotate(-2deg)",
            }}
          >
            NO-GO
          </div>
        </div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ fontSize: 80, lineHeight: 1.04, letterSpacing: -3, maxWidth: 760 }}>The release desk for Jira teams</div>
          <div style={{ marginTop: 28, fontSize: 30, lineHeight: 1.35, color: "#8891a1", maxWidth: 940 }}>
            Stamps every fix version Clear, Hold or No-go, and fails the deploy step until it is clear.
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 12, fontSize: 24, color: "#8891a1" }}>
          <div style={{ width: 10, height: 10, borderRadius: 5, background: "#5ab9fc" }} />
          Built on Atlassian Forge
        </div>
      </div>
    ),
    { ...size },
  );
}
