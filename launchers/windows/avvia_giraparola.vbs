Set sh = CreateObject("WScript.Shell")
sh.Run """" & Replace(WScript.ScriptFullName, "avvia_giraparola.vbs", "avvia_giraparola.bat") & """", 0, False