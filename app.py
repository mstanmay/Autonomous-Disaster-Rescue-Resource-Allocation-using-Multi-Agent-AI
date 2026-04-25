
import streamlit as st
import json
import os
import time
from orchestrator import run_disaster_simulation_timeline

# ---------------- PAGE CONFIG ----------------
st.set_page_config(
    page_title="Autonomous Disaster Rescue",
    layout="wide",
    initial_sidebar_state="expanded"
)

# ---------------- CUSTOM CSS ----------------
st.markdown("""
<style>
.main {
    background-color: #0f172a;
}
h1 {
    font-size: 48px !important;
}
.agent-card {
    background-color: #1e293b;
    padding: 20px;
    border-radius: 12px;
    margin-bottom: 15px;
    box-shadow: 0px 4px 12px rgba(0,0,0,0.3);
}
.metric-box {
    background-color: #1e293b;
    padding: 15px;
    border-radius: 10px;
}
</style>
""", unsafe_allow_html=True)

# ---------------- HEADER ----------------
st.markdown("## 🚨 Autonomous Disaster Rescue System")
st.markdown("### Series Multi-Agent AI Simulation")

# ---------------- SIDEBAR ----------------
st.sidebar.title("⚙️ Control Panel")

dataset_files = os.listdir("datasets")
dataset = st.sidebar.selectbox("📂 Choose Scenario", dataset_files)

model = st.sidebar.selectbox(
    "🧠 Select AI Model",
    ["llama3", "mistral", "phi3"]
)

run = st.sidebar.button("▶ Run Simulation")

# ---------------- LOAD DATA ----------------
with open(f"datasets/{dataset}") as f:
    scenario = json.load(f)

st.sidebar.markdown("### 📑 Scenario Preview")
st.sidebar.json(scenario)

# ---------------- MAIN ----------------
if run:

    st.markdown("## 🕒 Agent Execution Timeline")

    progress = st.progress(0)
    status = st.empty()

    start_time = time.time()

    timeline, performance = run_disaster_simulation_timeline(scenario, model)
    total = len(timeline)

    for i, (agent, output) in enumerate(timeline):

        status.markdown(f"⏳ **{agent} running...**")
        time.sleep(0.6)

        progress.progress((i + 1) / total)

        st.markdown(f"""
        <div class="agent-card">
        <h4>✅ {agent}</h4>
        </div>
        """, unsafe_allow_html=True)

        st.json(output)

    end_time = time.time()

    status.success("🎉 Simulation Completed")

    # ---------------- PERFORMANCE SECTION ----------------
    st.markdown("## 📊 Performance Metrics")

    col1, col2 = st.columns(2)

    with col1:
        st.metric(
            label="Total Execution Time (seconds)",
            value=round(end_time - start_time, 2)
        )

    with col2:
        st.metric(
            label="Agents Executed",
            value=len(timeline)
        )

    st.markdown("### ⏱ Individual Agent Times")

    for agent, time_taken in performance.items():
        st.write(f"**{agent}** → {time_taken} sec")
