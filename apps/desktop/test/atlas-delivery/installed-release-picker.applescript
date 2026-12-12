on run argv
  set desktopPID to (item 1 of argv) as integer
  set folderPath to item 2 of argv
  tell application "System Events"
    if not UI elements enabled then error "Accessibility automation is unavailable"
    set targetProcess to first application process whose unix id is desktopPID
    set frontmost of targetProcess to true
    set foundDialog to false
    repeat 150 times
      if (count of windows of targetProcess) > 1 then set foundDialog to true
      if (count of windows of targetProcess) > 0 then
        if (count of sheets of window 1 of targetProcess) > 0 then set foundDialog to true
      end if
      if foundDialog then exit repeat
      delay 0.2
    end repeat
    if not foundDialog then error "Owned native folder dialog was not found"
    tell targetProcess
      keystroke "g" using {command down, shift down}
      delay 1
      keystroke folderPath
      key code 36
      delay 1
      key code 36
    end tell
  end tell
  return "native folder dialog submitted"
end run
