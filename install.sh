#!/bin/sh
# Onion Tunnels Installer Script
# Detects OS and architecture, downloads the appropriate binary, and installs Onion Tunnels

set -e  # Exit on error

# Version configurations
ELTOR_APP_VERSION="0.0.18"
ELTORD_VERSION="0.0.2"
# The apps are files of the website. script.js has the same addresses.
MAC_APP_URL="https://oniontunnels.com/downloads/Onion-Tunnels-0.0.19-apple-silicon.dmg"
LINUX_APP_URL="https://oniontunnels.com/downloads/Onion-Tunnels-0.0.19-amd64.deb"
DOWNLOAD_URL=""

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
PURPLE='\033[0;35m'
NC='\033[0m' # No Color

# Print with color
print_info() {
    printf "${BLUE}ℹ${NC} %s\n" "$1"
}

print_success() {
    printf "${GREEN}✓${NC} %s\n" "$1"
}

print_error() {
    printf "${RED}✗${NC} %s\n" "$1"
}

print_warning() {
    printf "${YELLOW}⚠${NC} %s\n" "$1"
}

print_header() {
    printf "\n${PURPLE}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${NC}\n"
    printf "${PURPLE}   Onion Tunnels Installer${NC}\n"
    printf "${PURPLE}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${NC}\n\n"
}

# Error handler
error_exit() {
    print_error "$1"
    print_info "For manual installation, visit: https://github.com/el-tor/eltor-app/releases"
    exit 1
}

# Check if a command exists
command_exists() {
    command -v "$1" >/dev/null 2>&1
}

# Detect OS
detect_os() {
    OS=$(uname -s)
    case "$OS" in
        Linux*)     OS_TYPE="Linux";;
        Darwin*)    OS_TYPE="Darwin";;
        MINGW*|MSYS*|CYGWIN*) OS_TYPE="Windows";;
        *)          error_exit "Unsupported operating system: $OS";;
    esac
    print_info "Detected OS: $OS_TYPE"
}

# Detect architecture
detect_arch() {
    ARCH=$(uname -m)
    case "$ARCH" in
        x86_64|amd64)   ARCH_TYPE="x86_64";;
        aarch64|arm64)  ARCH_TYPE="aarch64";;
        armv7l)         ARCH_TYPE="armv7";;
        *)              error_exit "Unsupported architecture: $ARCH";;
    esac
    print_info "Detected architecture: $ARCH_TYPE"
}

# Check required dependencies
check_dependencies() {
    print_info "Checking dependencies..."
    
    if ! command_exists curl; then
        error_exit "curl is required but not installed. Please install curl and try again."
    fi
    
    # Check for jq (optional, we'll fallback to grep/sed if not available)
    if command_exists jq; then
        HAS_JQ=true
        print_success "Found jq"
    else
        HAS_JQ=false
        print_warning "jq not found, will use grep/sed fallback"
    fi
}

# Fetch latest release info from GitHub
fetch_release_info() {
    if [ "$INSTALL_DAEMON" = true ]; then
        print_info "Using relay daemon version: v$ELTORD_VERSION"
        VERSION="v$ELTORD_VERSION"
        return
    fi
    
    # These apps come from the website, not from GitHub
    if [ "$OS_TYPE" = "Darwin" ] || [ "$OS_TYPE-$ARCH_TYPE" = "Linux-x86_64" ]; then
        return
    fi
    
    print_info "Fetching latest release information..."
    
    RELEASE_URL="https://api.github.com/repos/el-tor/eltor-app/releases/latest"
    RELEASE_JSON=$(curl -sS "$RELEASE_URL") || error_exit "Failed to fetch release information from GitHub"
    
    if [ -z "$RELEASE_JSON" ]; then
        error_exit "Empty response from GitHub API"
    fi
    
    # Extract version tag
    if [ "$HAS_JQ" = true ]; then
        VERSION=$(printf '%s\n' "$RELEASE_JSON" | jq -r '.tag_name')
    else
        VERSION=$(printf '%s\n' "$RELEASE_JSON" | grep -o '"tag_name": *"[^"]*"' | head -1 | sed 's/.*: *"\([^"]*\)".*/\1/')
    fi
    
    if [ -z "$VERSION" ] || [ "$VERSION" = "null" ]; then
        error_exit "Could not determine latest version"
    fi
    
    print_success "Latest version: $VERSION"
}

# Determine the correct asset filename based on OS and architecture
get_asset_name() {
    if [ "$INSTALL_DAEMON" = true ]; then
        # eltord daemon uses zip files with specific naming
        case "$OS_TYPE" in
            Darwin)
                if [ "$ARCH_TYPE" = "aarch64" ]; then
                    DAEMON_ARCH="arm64"
                else
                    DAEMON_ARCH="x86_64"
                fi
                ASSET_PATTERN="eltord-macOS-${DAEMON_ARCH}.zip"
                ASSET_EXT="zip"
                ;;
            Linux)
                if [ "$ARCH_TYPE" = "aarch64" ]; then
                    DAEMON_ARCH="arm64"
                else
                    DAEMON_ARCH="x86_64"
                fi
                ASSET_PATTERN="eltord-linux-${DAEMON_ARCH}.zip"
                ASSET_EXT="zip"
                ;;
            Windows)
                ASSET_PATTERN="eltord-windows-x86_64.zip"
                ASSET_EXT="zip"
                ;;
        esac
        print_info "Looking for daemon asset: $ASSET_PATTERN"
        return
    fi
    
    # Regular eltor-app installation
    case "$OS_TYPE" in
        Darwin)
            if [ "$ARCH_TYPE" != "aarch64" ]; then
                error_exit "The Mac app needs an Apple chip (M1 or later)."
            fi
            DOWNLOAD_URL="$MAC_APP_URL"
            FILENAME=$(basename "$DOWNLOAD_URL")
            return
            ;;
        Linux)
            if [ "$ARCH_TYPE" = "aarch64" ]; then
                ASSET_PATTERN="arm64.*deb"
            else
                DOWNLOAD_URL="$LINUX_APP_URL"
                FILENAME=$(basename "$DOWNLOAD_URL")
                return
            fi
            ASSET_EXT="deb"
            ;;
        Windows)
            ASSET_PATTERN=".*exe"
            ASSET_EXT="exe"
            ;;
    esac
    
    print_info "Looking for asset matching: $ASSET_PATTERN"
}

# Find and extract download URL
find_download_url() {
    if [ "$INSTALL_DAEMON" = true ]; then
        # Direct URL for eltord daemon
        DOWNLOAD_URL="https://github.com/el-tor/eltord/releases/download/v${ELTORD_VERSION}/${ASSET_PATTERN}"
        FILENAME="$ASSET_PATTERN"
        print_success "Daemon download URL: $DOWNLOAD_URL"
        return
    fi
    
    if [ -n "$DOWNLOAD_URL" ]; then
        print_success "Found: $FILENAME"
        return
    fi
    
    print_info "Finding download URL for your platform..."
    
    if [ "$HAS_JQ" = true ]; then
        DOWNLOAD_URL=$(printf '%s\n' "$RELEASE_JSON" | jq -r ".assets[] | select(.name | test(\"$ASSET_PATTERN\"; \"i\")) | .browser_download_url" | head -1)
    else
        # Fallback: extract browser_download_url matching our pattern
        DOWNLOAD_URL=$(printf '%s\n' "$RELEASE_JSON" | grep -o '"browser_download_url": *"[^"]*'"$ASSET_EXT"'"' | grep -i "$ASSET_EXT" | head -1 | sed 's/.*: *"\([^"]*\)".*/\1/')
    fi
    
    if [ -z "$DOWNLOAD_URL" ] || [ "$DOWNLOAD_URL" = "null" ]; then
        print_error "Could not find suitable release for your platform"
        print_info "OS: $OS_TYPE, Architecture: $ARCH_TYPE"
        error_exit "Please download manually from: https://github.com/el-tor/eltor-app/releases"
    fi
    
    # Extract filename from URL
    FILENAME=$(basename "$DOWNLOAD_URL")
    print_success "Found: $FILENAME"
}

# Download the file
download_file() {
    print_info "Downloading $([ "$INSTALL_DAEMON" = true ] && echo "relay daemon" || echo "Onion Tunnels")..."
    
    TEMP_DIR=$(mktemp -d)
    DOWNLOAD_PATH="$TEMP_DIR/$FILENAME"
    
    if curl -L --progress-bar -o "$DOWNLOAD_PATH" "$DOWNLOAD_URL"; then
        print_success "Download completed: $DOWNLOAD_PATH"
    else
        rm -rf "$TEMP_DIR"
        error_exit "Download failed"
    fi
}

# Install based on OS
install_package() {
    if [ "$INSTALL_DAEMON" = true ]; then
        install_daemon
        return
    fi
    
    print_info "Installing Onion Tunnels..."
    
    case "$OS_TYPE" in
        Darwin)
            print_info "Opening .dmg installer..."
            print_warning "Please drag the app to your Applications folder when the installer opens"
            open "$DOWNLOAD_PATH"
            print_success "Installer opened. Follow the on-screen instructions."
            print_warning "\n⚠️  Security Notice:"
            print_info "If macOS blocks the app with 'Apple could not verify', use one of these methods:"
            print_info "\n  Method 1 (Easiest):"
            print_info "    1. Go to System Settings > Privacy & Security"
            print_info "    2. Scroll down to Security section"
            print_info "    3. Click 'Open Anyway' next to the message about the app"
            print_info "\n  Method 2:"
            print_info "    1. Go to Applications folder"
            print_info "    2. Right-click Onion Tunnels and select 'Open'"
            print_info "    3. Click 'Open' in the dialog that appears"
            print_info "\nThis only needs to be done once.\n"
            if [ -d /Applications/eltor.app ]; then
                print_warning "The old version is called eltor. Quit it and delete eltor.app from Applications."
            fi
            ;;
            
        Linux)
            if command_exists dpkg; then
                print_info "Installing .deb package..."
                if ! sudo dpkg -i "$DOWNLOAD_PATH"; then
                    print_info "Installing the packages it needs..."
                    sudo apt-get install -f -y || error_exit "Could not install the packages it needs"
                fi
                print_success "Onion Tunnels installed successfully!"
                print_info "Open Onion Tunnels from your applications menu"
            else
                print_error "dpkg not found. Please install manually:"
                print_info "Download: $DOWNLOAD_URL"
                error_exit "Manual installation required"
            fi
            ;;
            
        Windows)
            print_info "Opening Windows installer..."
            print_warning "Please run the downloaded .exe file to install Onion Tunnels"
            print_info "Location: $DOWNLOAD_PATH"
            # Try to open the file
            start "$DOWNLOAD_PATH" 2>/dev/null || cmd.exe /c start "$DOWNLOAD_PATH" 2>/dev/null || true
            print_success "Installer ready. Follow the on-screen instructions."
            ;;
    esac
}

# Install eltord daemon
install_daemon() {
    print_info "Installing relay daemon..."
    
    # Check for unzip
    if ! command_exists unzip; then
        error_exit "unzip is required but not installed. Please install unzip and try again."
    fi
    
    # Extract the zip file
    EXTRACT_DIR="$TEMP_DIR/eltord"
    mkdir -p "$EXTRACT_DIR"
    
    if ! unzip -q "$DOWNLOAD_PATH" -d "$EXTRACT_DIR"; then
        error_exit "Failed to extract daemon archive"
    fi
    
    # Find the eltord binary (search recursively)
    if [ "$OS_TYPE" = "Windows" ]; then
        ELTORD_BINARY=$(find "$EXTRACT_DIR" -type f -name "eltord.exe" | head -1)
    else
        ELTORD_BINARY=$(find "$EXTRACT_DIR" -type f -name "eltord" | head -1)
    fi
    
    if [ -z "$ELTORD_BINARY" ]; then
        print_error "Could not find eltord binary in archive"
        print_info "Archive contents:"
        ls -R "$EXTRACT_DIR"
        error_exit "Binary not found"
    fi
    
    print_info "Found binary: $ELTORD_BINARY"
    
    # Install based on OS
    case "$OS_TYPE" in
        Darwin|Linux)
            INSTALL_DIR="/usr/local/bin"
            print_info "Installing eltord to $INSTALL_DIR..."
            
            if [ -w "$INSTALL_DIR" ]; then
                cp "$ELTORD_BINARY" "$INSTALL_DIR/eltord"
                chmod +x "$INSTALL_DIR/eltord"
            else
                sudo cp "$ELTORD_BINARY" "$INSTALL_DIR/eltord"
                sudo chmod +x "$INSTALL_DIR/eltord"
            fi
            
            print_success "Relay daemon installed successfully!"
            print_info "Run 'eltord --help' to see available commands"
            ;;
            
        Windows)
            INSTALL_DIR="$HOME/bin"
            mkdir -p "$INSTALL_DIR"
            print_info "Installing eltord to $INSTALL_DIR..."
            cp "$ELTORD_BINARY" "$INSTALL_DIR/eltord.exe"
            chmod +x "$INSTALL_DIR/eltord.exe" 2>/dev/null || true
            print_success "eltord installed to $INSTALL_DIR"
            print_warning "Make sure $INSTALL_DIR is in your PATH"
            print_info "Run 'eltord.exe --help' to see available commands"
            ;;
    esac
}

# Cleanup
cleanup() {
    if [ -n "$TEMP_DIR" ] && [ -d "$TEMP_DIR" ]; then
        print_info "Cleaning up temporary files..."
        # For macOS, keep the file a bit longer so it can be opened
        if [ "$OS_TYPE" != "Darwin" ] && [ "$OS_TYPE" != "Windows" ]; then
            rm -rf "$TEMP_DIR"
        fi
    fi
}

# Main installation flow
main() {
    print_header
    
    # Parse arguments
    INSTALL_DAEMON=false
    if [ "$1" = "--daemon" ]; then
        INSTALL_DAEMON=true
        print_info "Installing relay daemon..."
    fi
    
    detect_os
    detect_arch
    check_dependencies
    fetch_release_info
    get_asset_name
    find_download_url
    download_file
    install_package
    
    if [ "$INSTALL_DAEMON" = true ]; then
        print_success "\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
        print_success "Relay daemon installation complete!"
        print_success "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n"
        
        print_info "Next steps:"
        printf "  1. Run 'eltord --help' to see available commands\n"
        printf "  2. Configure your relay settings\n"
        printf "  3. Start earning sats by routing traffic\n\n"
        
        print_info "Documentation: https://github.com/el-tor/eltord"
        print_info "Support: https://github.com/el-tor/eltord/issues"
    else
        print_success "\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
        print_success "Onion Tunnels installation complete!"
        print_success "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n"
        
        print_info "Next steps:"
        printf "  1. Launch the app from your applications\n"
        printf "  2. Configure your Lightning wallet\n"
        printf "  3. Start browsing privately or run a relay\n\n"
        
        print_info "Documentation: https://github.com/el-tor/eltor-app"
        print_info "Support: https://github.com/el-tor/eltor-app/issues"
    fi
    
    cleanup
}

# Run main function
main "$@"
