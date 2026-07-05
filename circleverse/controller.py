"""
Circleverse Interactive Controller
Provides command-line interface for controlling simulations
"""

import sys
import os
from datetime import datetime
from simulation import CircleverseSimulation
from setup import create_example_simulation, create_random_circlverse, create_simulation_from_config
from visualization import visualize_simulation, print_statistics, plot_wealth_distribution
import matplotlib.pyplot as plt


class SimulationController:
    """Interactive controller for Circleverse simulations"""
    
    def __init__(self, simulation: CircleverseSimulation = None, output_dir: str = "output"):
        self.simulation = simulation or create_example_simulation()
        self.running = True
        self.output_dir = output_dir
        # Create output directory if it doesn't exist
        os.makedirs(self.output_dir, exist_ok=True)
    
    def save_visualization(self, fig, suffix: str = ""):
        """Save visualization to output directory"""
        timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
        month_str = f"month_{self.simulation.current_month:03d}"
        filename = f"visualization_{month_str}"
        if suffix:
            filename += f"_{suffix}"
        filename += f"_{timestamp}.png"
        filepath = os.path.join(self.output_dir, filename)
        fig.savefig(filepath, dpi=150, facecolor="#101010", bbox_inches='tight')
        print(f"Visualization saved to: {filepath}")
        return filepath
    
    def print_menu(self):
        """Print command menu"""
        print("\n" + "="*60)
        print("CIRCLEVERSE SIMULATION CONTROLLER")
        print("="*60)
        print(f"Current Month: {self.simulation.current_month}")
        print(f"Status: {'PAUSED' if self.simulation.is_paused else 'RUNNING'}")
        print(f"Output Directory: {self.output_dir}")
        print("\nCommands:")
        print("  [s]tep <N>        - Step simulation N months (default: 1) [auto-displays & saves]")
        print("  [r]un <N>         - Run simulation until month N [auto-displays & saves]")
        print("  [p]ause           - Pause simulation")
        print("  [u]npause         - Resume simulation")
        print("  [v]isualize       - Show visualization (also saves to output/)")
        print("  [stats]           - Print statistics")
        print("  [hist]ogram       - Show wealth distribution histogram (also saves)")
        print("  [e]xport <file>   - Export data to CSV")
        print("  [r]eset           - Reset simulation to month 0")
        print("  [q]uit            - Exit")
        print("="*60)
    
    def handle_command(self, command: str) -> bool:
        """
        Handle a command. Returns False if should quit.
        """
        parts = command.strip().split()
        if not parts:
            return True
        
        cmd = parts[0].lower()
        
        try:
            if cmd in ['s', 'step']:
                n = int(parts[1]) if len(parts) > 1 else 1
                self.simulation.step(n)
                print(f"Stepped {n} month(s). Current month: {self.simulation.current_month}")
                # Auto-display and save visualization
                print("Generating visualization...")
                fig = visualize_simulation(self.simulation)
                self.save_visualization(fig, "step")
                plt.show()
            
            elif cmd in ['r', 'run']:
                if len(parts) > 1:
                    target = int(parts[1])
                    self.simulation.run_until(target)
                    print(f"Ran until month {target}. Current month: {self.simulation.current_month}")
                    # Auto-display and save visualization
                    print("Generating visualization...")
                    fig = visualize_simulation(self.simulation)
                    self.save_visualization(fig, "run")
                    plt.show()
                else:
                    print("Usage: run <target_month>")
            
            elif cmd in ['p', 'pause']:
                self.simulation.pause()
                print("Simulation paused.")
            
            elif cmd in ['u', 'unpause', 'resume']:
                self.simulation.resume()
                print("Simulation resumed.")
            
            elif cmd in ['v', 'visualize', 'viz']:
                print("Generating visualization...")
                fig = visualize_simulation(self.simulation)
                self.save_visualization(fig, "manual")
                plt.show()
                print("Visualization displayed and saved.")
            
            elif cmd == 'stats':
                print_statistics(self.simulation)
            
            elif cmd in ['hist', 'histogram']:
                print("Generating wealth distribution histogram...")
                fig, ax = plt.subplots(1, 1, figsize=(8, 6), facecolor="#101010")
                plot_wealth_distribution(ax, self.simulation)
                # Save histogram
                timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
                month_str = f"month_{self.simulation.current_month:03d}"
                filename = f"histogram_{month_str}_{timestamp}.png"
                filepath = os.path.join(self.output_dir, filename)
                fig.savefig(filepath, dpi=150, facecolor="#101010", bbox_inches='tight')
                print(f"Histogram saved to: {filepath}")
                plt.show()
                print("Histogram displayed and saved.")
            
            elif cmd in ['e', 'export']:
                filename = parts[1] if len(parts) > 1 else "circleverse_export.csv"
                self.simulation.export_to_csv(filename)
                print(f"Data exported to {filename}")
            
            elif cmd == 'reset':
                self.simulation.reset()
                print("Simulation reset to month 0.")
            
            elif cmd in ['q', 'quit', 'exit']:
                return False
            
            else:
                print(f"Unknown command: {cmd}")
                print("Type 'help' or press Enter to see menu")
        
        except Exception as e:
            print(f"Error: {e}")
        
        return True
    
    def run_interactive(self):
        """Run interactive command loop"""
        print("\nWelcome to Circleverse Simulation Controller!")
        self.print_menu()
        
        while self.running:
            try:
                command = input("\n> ").strip()
                if command.lower() in ['help', 'h', '?', '']:
                    self.print_menu()
                else:
                    self.running = self.handle_command(command)
            except KeyboardInterrupt:
                print("\n\nInterrupted. Exiting...")
                break
            except EOFError:
                break
        
        print("Goodbye!")


def main():
    """Main entry point"""
    import argparse
    
    parser = argparse.ArgumentParser(description="Circleverse Simulation Controller")
    parser.add_argument('--example', action='store_true', 
                       help='Use example simulation')
    parser.add_argument('--random', type=int, nargs=2, metavar=('NUM_CV', 'NUM_HH'),
                       help='Create random simulation with NUM_CV circlverses and NUM_HH households each')
    parser.add_argument('--run', type=int, metavar='MONTHS', default=None,
                       help='Run simulation for MONTHS before other operations (can combine with --visualize, --export)')
    parser.add_argument('--export', type=str, metavar='FILE', default=None,
                       help='Export data to FILE and exit')
    parser.add_argument('--visualize', action='store_true',
                       help='Show visualization (can combine with --run to specify months)')
    
    args = parser.parse_args()
    
    # Create simulation
    if args.random:
        num_cv, num_hh = args.random
        sim = CircleverseSimulation()
        for i in range(num_cv):
            cv = create_random_circlverse(f"Town_{i+1:02d}", num_hh)
            sim.add_circlverse(cv)
    else:
        sim = create_example_simulation()
    
    controller = SimulationController(sim)
    
    # Handle non-interactive modes
    output_dir = "output"
    os.makedirs(output_dir, exist_ok=True)
    
    # Run simulation if --run is specified
    if args.run is not None:
        print(f"Running simulation for {args.run} months...")
        sim.run_until(args.run)
        print_statistics(sim)
    
    # Export data if requested
    if args.export:
        # Use output directory if no path specified
        if not os.path.dirname(args.export):
            export_path = os.path.join(output_dir, args.export)
        else:
            export_path = args.export
        sim.export_to_csv(export_path)
        print(f"Data exported to {export_path}")
    
    # Visualize if requested
    if args.visualize:
        print("\nGenerating visualization...")
        fig = visualize_simulation(sim)
        # Save visualization
        timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
        month_str = f"month_{sim.current_month:03d}"
        filename = f"visualization_{month_str}_{timestamp}.png"
        filepath = os.path.join(output_dir, filename)
        fig.savefig(filepath, dpi=150, facecolor="#101010", bbox_inches='tight')
        print(f"Visualization saved to: {filepath}")
        plt.show()
    
    # If no flags specified, or if only --run was specified without --visualize/--export, run interactive
    if not any([args.run is not None, args.export, args.visualize]):
        controller.run_interactive()


if __name__ == "__main__":
    main()
