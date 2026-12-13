on run argv
  set desktopPID to (item 1 of argv) as integer
  set folderPath to item 2 of argv
  if folderPath does not end with ("installed-project-" & (item 3 of argv)) then error "Unexpected fixture"
  set the clipboard to (folderPath & "/")
  tell application "System Events"
    if not UI elements enabled then error "Accessibility automation is unavailable"
    set targetProcess to first application process whose unix id is desktopPID
    tell targetProcess
      set frontmost to true
      set foundDialog to false
      repeat 80 times
        if (count of windows) > 1 then set foundDialog to true
        if (count of windows) > 0 then
          if (count of sheets of window 1) > 0 then set foundDialog to true
        end if
        if foundDialog and frontmost then exit repeat
        delay 0.2
      end repeat
      if not foundDialog or not frontmost then error "No owned foreground picker"
      delay 1.5
      keystroke "g" using {command down, shift down}
      delay 1
      repeat 24 times
        set ready to false
        try
          set focusedControl to value of attribute "AXFocusedUIElement"
          if (role of focusedControl as text) is in {"AXTextField", "AXComboBox", "AXTextArea"} then set ready to true
        end try
        if ready then exit repeat
        delay 0.2
      end repeat
      if not frontmost then error "Lost the folder dialog"
      keystroke "a" using command down
      delay 0.3
      keystroke "v" using command down
      delay 2.5
      set submittedPath to ""
      try
        set submittedPath to value of (value of attribute "AXFocusedUIElement") as text
      end try
      if submittedPath is not "" and submittedPath is not "missing value" then
        if submittedPath is not folderPath and submittedPath is not (folderPath & "/") then error "Native field does not match fixture"
      end if
      if not frontmost then error "Path field lost focus"
      key code 36
      delay 3
      if not frontmost then error "Open panel lost focus"
      key code 36
      repeat 44 times
        delay 0.25
        if (count of windows) is 1 then
          if (count of sheets of window 1) is 0 then return "native folder dialog submitted and closed"
        end if
      end repeat
      error "Native panel did not close"
    end tell
  end tell
end run
