#!/usr/bin/env python3
"""Run the same evidence checks and simulation as the scheduled NBA ML job."""
if __package__:
    from .audit_nba_ml_betting_readiness import main as audit
    from .simulate_nba_ml import main as simulate
else:
    from audit_nba_ml_betting_readiness import main as audit
    from simulate_nba_ml import main as simulate


def main():
    audit()
    simulate()


if __name__ == "__main__":
    main()
