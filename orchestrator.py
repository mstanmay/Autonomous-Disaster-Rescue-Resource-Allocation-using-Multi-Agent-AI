
from agents import *

def run_disaster_simulation_timeline(scenario):
    timeline = []

    situation = situation_agent(scenario)
    timeline.append(("Situation Analysis", situation))

    plan = planning_agent(situation)
    timeline.append(("Rescue Planning", plan))

    resources = resource_agent(plan)
    timeline.append(("Resource Allocation", resources))

    risks = risk_agent(resources)
    timeline.append(("Risk & Ethics Check", risks))

    final = command_agent({
        "situation": situation,
        "plan": plan,
        "resources": resources,
        "risks": risks
    })
    timeline.append(("Final Command", final))

    return timeline
